"""Browser smoke for project navigation, unsaved edits and canvas selection. Vite required."""
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
fixture=json.loads(subprocess.check_output(['node','--experimental-strip-types','--input-type=module','-e',"""
import {workspace,project,scenario} from './src/frontend/src/domain/workspace.ts';
import {initial,blankModel} from './src/frontend/src/domain/model.ts';
const w=workspace(initial(),'Pedidos','Base');
w.projects[0].scenarios.push(scenario('Pico',{...initial(),title:'Pedidos pico'}));
w.projects.push(project('Análisis',blankModel('Análisis'),'Base'));
console.log(JSON.stringify(w));
"""],cwd=root,text=True))
out=Path(tempfile.mkdtemp(prefix='archforge-switch-qa-'))
print('Screenshots:',out)

def switch(page,name,search=None):
    page.get_by_role('button',name='Cambiar proyecto',exact=True).click()
    if search is not None:page.get_by_label('Buscar proyectos…',exact=True).fill(search)
    page.locator('.project-switch-option').filter(has_text=name).click()

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox','--disable-dev-shm-usage'],headless=True)
    page=browser.new_page(viewport={'width':1500,'height':900})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/api/auth/session',lambda r:r.fulfill(json={'id':'test','username':'test','role':'member','enabled':True}))
    pending=[]
    saved=[fixture]
    def api(route):
        if route.request.method=='PUT':pending.append(route)
        else:route.fulfill(json=saved[-1])
    page.route('**/api/workspace',api)
    page.goto('http://127.0.0.1:5173/')
    page.locator('.project-card-main').filter(has_text='Pedidos').click()
    page.get_by_label('Cambiar escenario').select_option(label='Pico')
    expect(page.locator('.canvas-head h1')).to_have_text('Pedidos pico')
    page.get_by_role('button',name='Simular',exact=True).click()
    expect(page.get_by_role('button',name='Pausar',exact=True)).to_be_visible()
    load=page.get_by_label('Usuarios concurrentes',exact=True)
    load.fill('777')
    load.press('Tab')
    expect(page.locator('.switch-dirty')).to_be_visible()
    page.get_by_role('button',name='Cambiar proyecto',exact=True).click()
    page.screenshot(path=str(out/'project-dropdown.png'))
    page.get_by_label('Buscar proyectos…',exact=True).fill('analisis')
    expect(page.locator('.project-switch-option')).to_have_count(1)
    page.locator('.project-switch-option').click()
    expect(page.locator('.canvas-head h1')).to_have_text('Análisis')
    expect(page.get_by_role('button',name='Simular',exact=True)).to_be_disabled()
    expect(page.locator('.toast')).to_contain_text('pendientes')
    switch(page,'Pedidos')
    expect(page.locator('.canvas-head h1')).to_have_text('Pedidos pico')
    expect(load).to_have_value('777')
    # In-flight save must not replace a newer edit or context.
    page.get_by_role('button',name='Guardar',exact=True).click()
    page.wait_for_timeout(200)
    assert len(pending)==1
    load.fill('888')
    load.press('Tab')
    switch(page,'Análisis')
    saved.append(pending[0].request.post_data_json)
    pending.pop(0).fulfill(status=204)
    expect(page.locator('.canvas-head h1')).to_have_text('Análisis')
    expect(page.locator('.switch-dirty')).to_be_visible()
    switch(page,'Pedidos')
    expect(load).to_have_value('888')
    page.get_by_role('button',name='Guardar',exact=True).click()
    page.wait_for_timeout(200)
    assert len(pending)==1
    saved.append(pending[0].request.post_data_json)
    pending.pop(0).fulfill(status=204)
    expect(page.locator('.switch-dirty')).to_have_count(0)
    assert saved[-1]['projects'][0]['scenarios'][1]['model']['workload']['users']==888
    page.get_by_label('Cambiar escenario').select_option(label='Base')
    expect(load).to_have_value('300')
    expect(page.locator('.switch-dirty')).to_have_count(0)
    page.get_by_role('button',name='Cambiar proyecto',exact=True).click()
    page.get_by_label('Buscar proyectos…',exact=True).fill('unknown')
    expect(page.locator('.switch-empty')).to_be_visible()
    page.keyboard.press('Escape')
    expect(page.get_by_role('button',name='Cambiar proyecto',exact=True)).to_be_focused()
    print('PASS quick switch, accent-insensitive search, scenario memory, dirty state and save race')
    # Select single, protect input Delete, then pan using the hand over a component.
    page.wait_for_timeout(400)
    nodes=page.locator('.component-node')
    original=nodes.count()
    assert original>2
    nodes.first.click()
    expect(nodes.first).to_have_class(re.compile(r'\bselected\b'))
    field=page.locator('.inspector-body input').first
    field.focus()
    field.press('Delete')
    expect(nodes).to_have_count(original)
    page.get_by_role('button',name='Desplazar canvas',exact=True).click()
    box=nodes.first.bounding_box()
    start=page.locator('.vue-flow__transformationpane').evaluate('(el)=>el.style.transform')
    positions=page.locator('.vue-flow__node').evaluate_all('(els)=>els.map(el=>el.style.transform)')
    page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2)
    page.mouse.down();page.mouse.move(box['x']+box['width']/2+75,box['y']+box['height']/2+40,steps=10);page.mouse.up()
    assert page.locator('.vue-flow__transformationpane').evaluate('(el)=>el.style.transform')!=start
    assert page.locator('.vue-flow__node').evaluate_all('(els)=>els.map(el=>el.style.transform)')==positions
    assert page.locator('.component-node.selected').count()==0
    page.get_by_role('button',name='Seleccionar',exact=True).click()
    # Right-button drag on empty background also pans in selection mode.
    pane=page.locator('.vue-flow__pane').bounding_box()
    start=page.locator('.vue-flow__transformationpane').evaluate('(el)=>el.style.transform')
    page.mouse.move(pane['x']+30,pane['y']+28);page.mouse.down(button='right');page.mouse.move(pane['x']+90,pane['y']+50,steps=8);page.mouse.up(button='right')
    assert page.locator('.vue-flow__transformationpane').evaluate('(el)=>el.style.transform')!=start
    assert page.locator('.vue-flow__node').evaluate_all('(els)=>els.map(el=>el.style.transform)')==positions
    page.get_by_role('button',name='Ajustar vista',exact=True).click()
    page.wait_for_timeout(400)
    # Drag a box from empty space to include all nodes.
    boxes=[n.bounding_box() for n in nodes.all()]
    x0=min(b['x'] for b in boxes)-12;y0=min(b['y'] for b in boxes)-12
    x1=max(b['x']+b['width'] for b in boxes)+12;y1=max(b['y']+b['height'] for b in boxes)+12
    page.mouse.move(x0,y0);page.mouse.down();page.mouse.move(x1,y1,steps=20);page.mouse.up()
    expect(page.locator('.component-node.selected')).to_have_count(original)
    expect(page.locator('.selection-summary')).to_be_visible()
    page.screenshot(path=str(out/'multiple-selection.png'))
    # Cancel batch confirmation, then use Ctrl+A and delete all.
    page.keyboard.press('Delete')
    page.locator('.confirm-dialog[open]').get_by_role('button',name='Cancelar',exact=True).click()
    expect(nodes).to_have_count(original)
    page.keyboard.press('Escape')
    expect(page.locator('.component-node.selected')).to_have_count(0)
    page.keyboard.press('Control+a')
    expect(page.locator('.component-node.selected')).to_have_count(original)
    page.keyboard.press('Delete')
    page.locator('.confirm-dialog[open]').get_by_role('button',name='Eliminar selección',exact=True).click()
    expect(nodes).to_have_count(0)
    expect(page.locator('.vue-flow__edge')).to_have_count(0)
    expect(page.get_by_role('button',name='Simular',exact=True)).to_be_disabled()
    expect(page.locator('.switch-dirty')).to_be_visible()
    page.get_by_label('Cambiar escenario').select_option(label='Pico')
    expect(nodes).to_have_count(original)
    nodes.first.click()
    page.keyboard.press('Delete')
    expect(nodes).to_have_count(original-1)
    # Header quick create uses the same blank wizard and keeps existing work.
    page.get_by_role('button',name='Cambiar proyecto',exact=True).click()
    page.locator('.project-switch-footer').get_by_role('button',name='Crear proyecto',exact=True).click()
    dialog=page.locator('dialog[open]')
    dialog.get_by_label('Nombre del nuevo proyecto').fill('Tercero')
    dialog.get_by_role('button',name='Crear y abrir').click()
    expect(page.locator('.canvas-head h1')).to_have_text('Tercero')
    expect(nodes).to_have_count(0)
    switch(page,'Pedidos')
    expect(nodes).to_have_count(original-1)
    assert not errors,errors
    print('PASS pointer selection, editing safety, hand panning, marquee, Ctrl+A, cancel and Delete; scenarios isolated')
    mobile=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True)
    mobile.add_init_script("localStorage.setItem('archforge.workspace.v2',"+json.dumps(json.dumps(fixture))+");localStorage.setItem('archforge.lang','en')")
    mobile.goto('http://127.0.0.1:5173/')
    mobile.locator('.project-card-main').filter(has_text='Pedidos').click()
    mobile.get_by_role('button',name='Switch project',exact=True).click()
    menu=mobile.locator('.project-switch-menu')
    expect(menu).to_be_visible()
    b=menu.bounding_box()
    assert b['x']>=0 and b['x']+b['width']<=391
    mobile.screenshot(path=str(out/'mobile-switch.png'))
    menu.locator('.project-switch-option').filter(has_text='Análisis').click()
    expect(mobile.locator('.canvas-head h1')).to_have_text('Análisis')
    mobile.get_by_role('button',name='Open project menu',exact=True).click()
    expect(mobile.get_by_label('Switch scenario')).to_be_visible()
    print('PASS mobile EN project switch and scenario menu')
    browser.close()
