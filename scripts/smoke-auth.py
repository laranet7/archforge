#!/usr/bin/env python3
"""Integration test against an explicitly disposable Compose database. Never run on real workspaces."""
import argparse
import copy
import http.cookiejar
import json
import os
import secrets
import urllib.error
import urllib.request
from urllib.parse import urlsplit
from uuid import uuid4

def client():
    return urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(base,opener,path,method='GET',data=None,csrf=True,expected=200):
    headers={}
    if csrf and method!='GET':headers['X-ArchForge-Request']='1'
    payload=None
    if data is not None:headers['Content-Type']='application/json';payload=json.dumps(data).encode()
    req=urllib.request.Request(base+path,data=payload,headers=headers,method=method)
    try:
        with opener.open(req,timeout=10) as response:code=response.status;body=response.read()
    except urllib.error.HTTPError as error:code=error.code;body=error.read()
    assert code==expected,(path,method,code,expected)
    return json.loads(body) if body and code==200 else None

def workspace(name):
    p,s=str(uuid4()),str(uuid4())
    resources={'cores':4,'memoryMb':8192,'os':'Linux'}
    config={'inherit':True,'enabled':True,'resources':resources,'cpuMs':0,'serviceMs':0,'baseMb':0,'requestMb':0,'limitRps':0,'hitRate':80,'queueLimit':10000}
    model={'version':1,'title':name,'resources':resources,
           'workload':{'users':10,'interactions':1,'endpoints':[{'id':'ep','method':'GET','path':'/health','weight':1,'calls':1,'complexity':1}]},
           'nodes':[{'id':'source','type':'component','position':{'x':0,'y':0},'data':{'kind':'source','label':'Source','technology':'HTTP','config':config}}],'edges':[]}
    return {'version':2,'activeProjectId':p,'activeScenarioId':s,'projects':[{'id':p,'name':name,'scenarios':[{'id':s,'name':name,'model':model,'versions':[]}]}]}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url',default='http://127.0.0.1:8190')
    parser.add_argument('--confirm-disposable-db',action='store_true')
    args=parser.parse_args();url=urlsplit(args.url)
    if not args.confirm_disposable_db or url.scheme!='http' or url.hostname!='127.0.0.1' or url.username or url.password or url.path not in ('','/') or url.query or url.fragment:
        parser.error('Disposable local HTTP database confirmation required.')
    base=args.url.rstrip('/');password=os.environ['ARCHFORGE_ADMIN_PASSWORD'];admin=client();member=client();anonymous=client()
    call(base,anonymous,'/api/workspace',expected=401)
    call(base,anonymous,'/api/auth/login','POST',{'username':'admin','password':password},csrf=False,expected=403)
    a=call(base,admin,'/api/auth/login','POST',{'username':'admin','password':password});assert a['role']=='admin'
    call(base,admin,'/api/workspace',expected=404) # abort if workspace exists
    name='qa-'+secrets.token_hex(4);pw=secrets.token_urlsafe(24)
    created=call(base,admin,'/api/accounts','POST',{'username':name,'password':pw});assert created['role']=='member'
    call(base,member,'/api/auth/login','POST',{'username':name,'password':pw})
    call(base,member,'/api/accounts',expected=403);call(base,member,'/api/legacy-workspace',expected=403);call(base,member,'/api/architecture',expected=403)
    call(base,member,'/api/workspace',expected=404)
    # A brand-new workspace and a partially built draft are valid persistent designs.
    empty={'version':2,'activeProjectId':'','activeScenarioId':'','projects':[]}
    call(base,member,'/api/workspace','PUT',empty,expected=204)
    assert call(base,member,'/api/workspace')==empty
    call(base,member,'/api/workspace','PUT',{**empty,'activeProjectId':'missing'},expected=400)
    draft=workspace('Blank draft');draft_model=draft['projects'][0]['scenarios'][0]['model']
    draft_model['nodes']=[];draft_model['workload']['endpoints']=[]
    call(base,member,'/api/workspace','PUT',draft,expected=204)
    assert call(base,member,'/api/workspace')==draft
    left,right=workspace('Admin QA'),workspace('Member QA')
    call(base,admin,'/api/workspace','PUT',left,expected=204)
    call(base,member,'/api/workspace','PUT',right,csrf=False,expected=403)
    call(base,member,'/api/workspace','PUT',right,expected=204)
    assert call(base,admin,'/api/workspace')==left
    assert call(base,member,'/api/workspace')==right
    call(base,member,'/api/workspace','PUT',{'version':999},expected=400)
    assert call(base,member,'/api/workspace')==right
    # New resilience fields survive round-trip, while an invalid schedule cannot overwrite the workspace.
    resilient=copy.deepcopy(right);model=resilient['projects'][0]['scenarios'][0]['model']
    for nid,kind,policy in (
        ('breaker','circuitBreaker',{'breaker':{'thresholdPct':50,'badTicks':2,'cooldownSec':4,'probeRps':30}}),
        ('router','replicaRouter',{'replica':{'readFallback':True,'maxLagMs':500,'replayFactor':1}}),
        ('db','database',{}),('replica','database',{}),
    ):
        node=copy.deepcopy(model['nodes'][0]);node['id']=nid;node['data'].update(kind=kind,label=nid,technology=kind)
        node['data']['config'].update(policy);model['nodes'].append(node)
    for source,target,policy in (
        ('source','breaker',{}),('breaker','router',{}),
        ('router','db',{'replicaRole':'primary'}),('router','replica',{'replicaRole':'replica','lagMs':50}),
    ):
        model['edges'].append({'id':source+'-'+target,'source':source,'target':target,'type':'traffic',
            'data':{'weight':1,'networkMs':1,**policy}})
    model['exampleId']='breaker'
    model['faults']=[{'id':'db-outage','targetType':'node','targetId':'db','kind':'outage','startSec':4,'durationSec':9,'value':100}]
    call(base,member,'/api/workspace','PUT',resilient,expected=204)
    assert call(base,member,'/api/workspace')==resilient
    broken=copy.deepcopy(resilient);broken['projects'][0]['scenarios'][0]['model']['faults'][0]['targetId']='missing'
    call(base,member,'/api/workspace','PUT',broken,expected=400)
    broken=copy.deepcopy(resilient);broken['projects'][0]['scenarios'][0]['model']['nodes'][1]['data']['config']['breaker']['probeRps']=0
    call(base,member,'/api/workspace','PUT',broken,expected=400)
    assert call(base,member,'/api/workspace')==resilient
    # 00014: dependency intent survives storage even if an edge is removed.
    dependency=copy.deepcopy(resilient)
    cfg=dependency['projects'][0]['scenarios'][0]['model']['nodes'][1]['data']['config']
    cfg['dependencyMode']='required';cfg['deepHealthCheck']=True
    call(base,member,'/api/workspace','PUT',dependency,expected=204)
    assert call(base,member,'/api/workspace')==dependency
    broken=copy.deepcopy(dependency);broken['projects'][0]['scenarios'][0]['model']['nodes'][1]['data']['config']['dependencyMode']='invalid'
    call(base,member,'/api/workspace','PUT',broken,expected=400)
    assert call(base,member,'/api/workspace')==dependency
    # Frontend and API share the closed allowlist of library provenance IDs.
    for example in ('monolith','layered','hexagonal','clean','modularMonolith','microservices','ecommerceMicroservices','ecommerceCheckout','eventDriven','cqrs','cacheAside','cdnStatic','rateLimited'):
        extended=copy.deepcopy(resilient);extended['projects'][0]['scenarios'][0]['model']['exampleId']=example
        call(base,member,'/api/workspace','PUT',extended,expected=204)
        assert call(base,member,'/api/workspace')==extended
    invalid=copy.deepcopy(resilient);invalid['projects'][0]['scenarios'][0]['model']['exampleId']='unsupported'
    call(base,member,'/api/workspace','PUT',invalid,expected=400)
    assert call(base,admin,'/api/workspace')==left
    call(base,admin,'/api/accounts/'+created['id']+'/enabled','PUT',{'enabled':False},expected=204)
    call(base,member,'/api/workspace',expected=401)
    call(base,member,'/api/auth/login','POST',{'username':name,'password':pw},expected=401)
    call(base,admin,'/api/auth/logout','POST',expected=204)
    call(base,admin,'/api/workspace',expected=401)
    print('PASS: anonymous, CSRF, role checks, per-owner storage, blank drafts, bad import, resilience round-trip and invalid schedule, revocation and logout')
if __name__=='__main__':main()
