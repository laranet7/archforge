"""00014: browser QA for compact controls, dependency migration and live incidents."""
import os, json, subprocess
from pathlib import Path
from tempfile import mkdtemp
from playwright.sync_api import sync_playwright, expect
root=Path(__file__).resolve().parents[1]
out=Path(mkdtemp(prefix='archforge-live-qa-'))
print('Screenshots:',out)
fixture=json.loads(subprocess.check_output(['node','--experimental-strip-types','--input-type=module','-e',"""
import {templateModel} from './src/domain/examples.ts';
import {initial,makeNode,makeEdge} from './src/domain/model.ts';
import {workspace,scenario} from './src/domain/workspace.ts';
const damaged=templateModel('failover');damaged.faults=[];damaged.edges=damaged.edges.filter(e=>e.id!=='api-a-db');damaged.nodes.forEach(n=>delete n.data.config.dependencyMode);
const live=initial();delete live.exampleId;live.title='Live chain';live.workload.endpoints=[live.workload.endpoints[0]];live.nodes=['source','api','database'].map((k,i)=>makeNode(k,i*300,0,'n'+i));live.edges=[makeEdge('n0','n1','a'),makeEdge('n1','n2','b')];
const w=workspace(damaged,'Live lab','Disconnected');w.projects[0].scenarios.push(scenario('Live chain',live));console.log(JSON.stringify(w));
"""],cwd=root/'src/frontend',text=True))
def open_page(browser, viewport, mobile=False):
    page=browser.new_page(viewport=viewport,is_mobile=mobile,device_scale_factor=1,has_touch=mobile)
    page.add_init_script("localStorage.setItem('archforge.workspace.v2', "+json.dumps(json.dumps(fixture))+");")
    page.goto('http://127.0.0.1:5173/')
    page.locator('.project-card-main').filter(has_text='Live lab').click()
    return page
def settings(page):
    page.get_by_role('button',name='Parámetros',exact=True).click()
    return page.locator('.request-parameters-dialog[open]')
def close_settings(dialog):
    dialog.get_by_role('button',name='Cerrar',exact=True).last.click()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox','--disable-dev-shm-usage'],headless=True)
    page=open_page(browser,{'width':1600,'height':900})
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.get_by_role('button',name='Ráfaga de peticiones',exact=True).click()
    page.get_by_role('button',name='Probar',exact=True).click()
    expect(page.locator('.request-results')).to_contain_text('50 / 100')
    expect(page.locator('.request-results')).to_contain_text('50')
    assert page.locator('.canvas').bounding_box()['height']>530
    page.screenshot(path=str(out/'dependency.png'))
    # Correctly configured deep check skips unhealthy branch.
    page.locator('.component-node').filter(has_text='Load balancer').click()
    page.get_by_label('Validar dependencias del destino').check()
    page.get_by_role('button',name='Probar',exact=True).click()
    expect(page.locator('.request-results')).to_contain_text('100 / 100')
    page.locator('.scenario-switch-label select').select_option(label='Live chain')
    # use fixed arrival groups; a pause lets a user intervene at deterministic clock points.
    page.get_by_role('button',name='Ráfaga de peticiones',exact=True).click()
    dialog=settings(page)
    dialog.get_by_label('Peticiones',exact=True).fill('6')
    dialog.get_by_label('Patrón de llegada').select_option('fixed')
    dialog.get_by_label('Cantidad por grupo').fill('2')
    dialog.get_by_label('Intervalo entre grupos (ms)').fill('600')
    page.screenshot(path=str(out/'settings.png'))
    close_settings(dialog)
    page.get_by_label('Velocidad',exact=True).select_option('1')
    page.get_by_role('button',name='En vivo',exact=True).click()
    expect(page.locator('.request-results')).to_contain_text('2 / 6',timeout=8000)
    page.locator('.request-header-actions').get_by_role('button',name='Pausar',exact=True).click()
    db=page.locator('.component-node').filter(has_text='Database')
    db.get_by_role('button',name='Interrumpir Database').click()
    expect(db).to_have_class(__import__('re').compile(r'runtime-offline'))
    page.screenshot(path=str(out/'live-offline.png'))
    # Cut a link then restore it at the same paused clock: design unchanged.
    edge=page.get_by_role('button',name='Interrumpir b',exact=True)
    expect(edge).to_be_visible();edge.click()
    expect(page.get_by_role('button',name='Restaurar b',exact=True)).to_be_visible()
    page.get_by_role('button',name='Restaurar b',exact=True).click()
    expect(page.get_by_role('button',name='Interrumpir b',exact=True)).to_be_visible()
    page.locator('.request-header-actions').get_by_role('button',name='Continuar',exact=True).click()
    expect(page.locator('.request-results')).to_contain_text('Errores 2',timeout=12000)
    page.locator('.request-header-actions').get_by_role('button',name='Pausar',exact=True).click()
    db.get_by_role('button',name='Restaurar Database').click()
    expect(db).not_to_have_class(__import__('re').compile(r'runtime-offline'))
    page.locator('.request-header-actions').get_by_role('button',name='Continuar',exact=True).click()
    expect(page.locator('.request-results')).to_contain_text('4 / 6',timeout=12000)
    expect(page.locator('.live-badge')).to_have_count(0)
    page.locator('.request-playback').get_by_role('button',name='Traza individual').click()
    expect(page.locator('.incident-history')).to_contain_text('Historial de incidentes (4)')
    expect(page.locator('.request-metrics-detail')).to_contain_text('4 / 6')
    page.screenshot(path=str(out/'incidents.png'))
    # Continuous mode preserves time when toggling at runtime.
    page.get_by_role('button',name='Tráfico continuo',exact=True).click()
    page.get_by_role('button',name='Simular',exact=True).click()
    page.get_by_role('button',name='Pausar',exact=True).first.click()
    db.get_by_role('button',name='Interrumpir Database').click()
    expect(db).to_have_class(__import__('re').compile(r'runtime-offline'))
    page.locator('.playback-bar').get_by_role('button').first.click()
    expect(page.locator('.metrics')).to_contain_text('0 RPS')
    db.get_by_role('button',name='Restaurar Database').click()
    page.locator('.playback-bar').get_by_role('button').first.click()
    # Import the extended checkout in a separate scenario (existing design stays intact).
    page.get_by_role('button',name='Plantillas de arquitectura',exact=True).click()
    library=page.locator('.example-dialog[open]')
    library.get_by_label('Buscar arquitectura o patrón…').fill('inventario y pagos')
    library.locator('.example-card').filter(has_text='Comercio electrónico · inventario y pagos').get_by_role('button',name='Importar plantilla').click()
    expect(page.locator('.component-node')).to_have_count(15)
    page.get_by_role('button',name='Recorrido de usuario',exact=True).click()
    page.get_by_role('button',name='Probar',exact=True).click()
    expect(page.locator('.request-results')).to_contain_text('370 / 370',timeout=12000)
    expect(page.locator('.journey-result-strip')).to_contain_text('100 / 100')
    assert not errors,errors
    mobile=open_page(browser,{'width':390,'height':844},True)
    mobile.on('pageerror',lambda e:errors.append(str(e)))
    mobile.get_by_role('button',name='Ráfaga de peticiones',exact=True).click()
    md=settings(mobile);md.get_by_label('Patrón de llegada').select_option('random')
    expect(md.get_by_label('Mínimo por grupo')).to_have_value('5')
    expect(md.get_by_label('Máximo por grupo')).to_have_value('10')
    assert md.bounding_box()['width']<=390
    mobile.screenshot(path=str(out/'mobile.png'));close_settings(md)
    assert not errors,errors
    print('PASS dependency cut, deep health, fixed batches, live node/link incidents, recovery, compact canvas, continuous, mobile random config, checkout')
    browser.close()
