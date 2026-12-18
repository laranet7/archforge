"""Local Chromium smoke; start Vite first. No real backend: connected persistence uses a test double."""
import json
import os
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

output=Path(tempfile.mkdtemp(prefix="archforge-onboarding-qa-"))
print("Screenshots:",output)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox','--disable-dev-shm-usage'],headless=True)
    page=browser.new_page(viewport={'width':1500,'height':900})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto('http://127.0.0.1:5173/')
    page.get_by_role('heading',name='Mis proyectos').wait_for()
    assert page.locator('.project-card').count()==0
    assert page.locator('.vue-flow').count()==0
    page.screenshot(path=str(output/'home.png'))
    page.get_by_role('button',name='Crear primer proyecto',exact=True).click()
    form=page.locator('dialog[open]')
    form.get_by_label('Nombre del nuevo proyecto').fill('Pedidos')
    form.get_by_role('button',name='Crear y abrir').click()
    page.locator('.canvas-head h1').get_by_text('Pedidos').wait_for()
    assert page.locator('.component-node').count()==0
    assert page.get_by_role('button',name='Simular',exact=True).is_disabled()
    assert page.locator('.metrics').count()==0
    page.screenshot(path=str(output/'blank-editor.png'))
    page.get_by_role('button',name='Añadir clientes',exact=True).click()
    page.locator('.component-node').wait_for()
    assert page.get_by_text('Representa usuarios que envían solicitudes.',exact=False).count()==1
    page.get_by_role('button',name='Añadir Backend API',exact=True).click()
    assert page.locator('.component-node').count()==2
    page.locator('.build-guide').get_by_role('button',name='Conectar',exact=False).click()
    assert page.locator('.vue-flow__edge').count()==1
    page.get_by_role('button',name='Configurar carga',exact=True).click()
    page.get_by_role('button',name='Añadir endpoint',exact=True).click()
    assert page.get_by_role('button',name='Simular',exact=True).is_enabled()
    page.get_by_role('button',name='Simular',exact=True).click()
    page.locator('.metrics').wait_for()
    assert '100' in page.locator('.metrics').inner_text()
    page.get_by_role('button',name='Pausar',exact=True).click()
    page.screenshot(path=str(output/'running-editor.png'))
    # A template imported into a populated project must become a different scenario.
    page.get_by_role('button',name='Plantillas de arquitectura',exact=True).click()
    gallery=page.locator('dialog[open]')
    card=gallery.locator('.example-card').filter(has=page.get_by_role('heading',name='Balanceador y API Gateway',exact=True))
    card.get_by_role('button',name='Información del ejemplo').click()
    gallery.get_by_role('heading',name='Cómo funciona el flujo').wait_for()
    page.screenshot(path=str(output/'example-info.png'))
    gallery.get_by_role('button',name='Importar plantilla',exact=True).click()
    page.locator('.canvas-head h1').get_by_text('Load balancer + API Gateway').wait_for()
    assert page.locator('.component-node').count()==6
    page.locator('.canvas-actions').get_by_role('button',name='Información del ejemplo',exact=True).click()
    page.locator('dialog[open]').get_by_role('heading',name='Qué puedes probar').wait_for()
    page.locator('dialog[open]').get_by_role('button',name='Cerrar').click()
    page.get_by_role('button',name='Revisión de arquitectura',exact=False).click()
    review=page.locator('dialog[open]')
    review.get_by_text('El balanceador tiene un único destino.',exact=False).wait_for()
    page.screenshot(path=str(output/'review.png'))
    review.get_by_role('button',name='Cerrar').click()
    page.get_by_role('button',name='Volver a proyectos',exact=True).click()
    page.get_by_role('heading',name='Mis proyectos').wait_for()
    assert page.locator('.project-card').count()==1
    page.reload()
    page.get_by_role('heading',name='Mis proyectos').wait_for()
    stored=page.evaluate("JSON.parse(localStorage.getItem('archforge.workspace.v2'))")
    assert len(stored['projects'][0]['scenarios'])==2
    assert len(stored['projects'][0]['scenarios'][0]['model']['nodes'])==2
    page.locator('.project-card-main').click()
    page.locator('.canvas-head h1').get_by_text('Load balancer + API Gateway').wait_for()
    assert not errors,errors
    print('PASS empty start, guided construction, explicit simulate, template import/info, review, home and reload')
    # A new connected account starts empty too; no implicit document is written.
    online=browser.new_page(viewport={'width':1200,'height':800})
    saved=[]
    online.route('**/api/auth/session',lambda route:route.fulfill(json={'id':'test','username':'test','role':'member','enabled':True}))
    def workspace(route):
        if route.request.method=='PUT':
            saved.append(route.request.post_data_json);route.fulfill(status=204)
        elif saved:route.fulfill(json=saved[-1])
        else:route.fulfill(status=404)
    online.route('**/api/workspace',workspace)
    online.goto('http://127.0.0.1:5173/')
    online.get_by_role('heading',name='Mis proyectos').wait_for()
    assert not saved
    online.get_by_role('button',name='Crear primer proyecto').click()
    online.locator('dialog[open]').get_by_label('Nombre del nuevo proyecto').fill('Borrador')
    online.locator('dialog[open]').get_by_role('button',name='Crear y abrir').click()
    online.get_by_role('button',name='Guardar',exact=True).click()
    online.wait_for_function("document.querySelector('.toast')")
    assert saved[-1]['projects'][0]['scenarios'][0]['model']['nodes']==[]
    online.reload();online.get_by_role('heading',name='Mis proyectos').wait_for()
    online.locator('.project-card-main').click()
    online.locator('.canvas-head h1').get_by_text('Borrador').wait_for()
    assert online.locator('.component-node').count()==0
    # New blank template loads into the existing scenario.
    online.get_by_role('button',name='Plantillas de arquitectura').click()
    online.locator('.example-card').first.get_by_role('button',name='Importar plantilla').click()
    online.locator('.canvas-head h1').get_by_text('Web application').wait_for()
    online.get_by_role('button',name='Guardar',exact=True).click()
    online.wait_for_timeout(300)
    assert len(saved[-1]['projects'][0]['scenarios'])==1
    print('PASS mock connected empty workspace, explicit draft save, reload and template into blank')
    mobile=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True)
    mobile.goto('http://127.0.0.1:5173/')
    mobile.get_by_role('button',name='Cambiar idioma').click()
    mobile.get_by_role('heading',name='My projects').wait_for()
    mobile.get_by_role('button',name='Create first project').click()
    bounds=mobile.locator('dialog[open]').bounding_box()
    assert bounds['x']>=0 and bounds['x']+bounds['width']<=391
    mobile.screenshot(path=str(output/'mobile-create.png'))
    mobile.locator('dialog[open]').get_by_label('New project name').fill('Mobile app')
    mobile.locator('dialog[open]').get_by_role('button',name='Create and open').click()
    mobile.locator('.canvas-head h1').get_by_text('Mobile app').wait_for()
    assert mobile.locator('.component-node').count()==0
    mobile.screenshot(path=str(output/'mobile-editor.png'))
    print('PASS mobile EN blank project')
    browser.close()
