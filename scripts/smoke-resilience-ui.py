"""Local UI smoke test; start Vite on port 5173 first. Requires Python Playwright and Chromium."""
from playwright.sync_api import sync_playwright
import json
import os
import tempfile
from pathlib import Path

output=Path(tempfile.mkdtemp(prefix="archforge-ui-qa-"))
print("Screenshots:",output)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox','--disable-dev-shm-usage'],headless=True)
    page=browser.new_page(viewport={'width':1500,'height':900},accept_downloads=True)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto('http://127.0.0.1:5173/')
    page.get_by_role('button',name='Crear ejemplo',exact=True).click(timeout=20000)
    page.locator('dialog[open]').get_by_role('button',name='Crear y abrir').click()
    nav=page.locator('nav.project-menu')
    nav.get_by_text('Análisis y pruebas',exact=True).click()
    nav.get_by_role('button',name='Laboratorios',exact=True).click(timeout=20000)
    dialog=page.locator('dialog[open]')
    dialog.get_by_role('heading',name='Circuit breaker y recuperación').wait_for()
    page.screenshot(path=str(output/'archforge-labs78.png'))
    dialog.locator('.lab-preset').filter(has_text='Circuit breaker y recuperación').get_by_role('button',name='Crear escenario de laboratorio').click()
    page.locator('.canvas-head h1').get_by_text('Circuit breaker recovery').wait_for()
    page.wait_for_timeout(300)
    nav.get_by_role('button',name='Resiliencia y fallos',exact=True).click()
    dialog=page.locator('dialog[open]')
    dialog.get_by_role('button',name='Ejecutar ensayo').click()
    dialog.locator('.experiment-chart').wait_for(timeout=20000)
    assert dialog.get_by_text('Fallos adicionales (neto)',exact=True).count()==1
    print('Experiment result:',dialog.locator('.experiment-panel .lab-summary').inner_text())
    page.screenshot(path=str(output/'archforge-experiment78.png'))
    # edit schedule but leave original simulated failure intact
    dialog.get_by_label('Objetivo',exact=True).select_option('edge:clients-api')
    dialog.get_by_label('Tipo de fallo').select_option('loss')
    dialog.get_by_label('Inicio (s)',exact=True).fill('20')
    dialog.get_by_label('Inicio (s)',exact=True).press('Tab')
    dialog.get_by_role('button',name='Agregar fallo').click()
    assert dialog.locator('.fault-row').count()==2
    dialog.get_by_role('button',name='Guardar calendario').click()
    dialog.get_by_text('Calendario aplicado al escenario.',exact=True).wait_for()
    dialog.get_by_role('button',name='Cerrar',exact=True).click()
    nav.get_by_role('button',name='Observabilidad',exact=True).click()
    page.get_by_label('Seguir endpoint').select_option('ep1')
    step=page.get_by_role('button',name='Avanzar 1 segundo')
    for _ in range(7):step.click()
    assert '7 s' in page.locator('.clock-value').inner_text()
    assert page.locator('.node-breaker.breaker-open').count()==1
    page.locator('.active-fault-chip').wait_for()
    page.get_by_label('Resaltar dependencia').select_option('node:db')
    assert page.locator('.component-node.impact-focused').count()>=3
    assert page.locator('.trace-row.trace-reject').count()>=1
    page.screenshot(path=str(output/'archforge-trace78.png'))
    # select circuit breaker and inspect technical config
    page.locator('.component-node').filter(has=page.get_by_text('Circuit breaker',exact=True)).first.click()
    page.locator('details.config-preview summary').click()
    with page.expect_download() as download:page.get_by_role('button',name='Descargar configuración',exact=True).click()
    d=json.load(open(download.value.path()));assert d['kind']=='circuitBreaker' and d['config']['breaker']['probeRps']==30
    # playback speed/pause and reset
    page.get_by_label('Velocidad',exact=True).select_option('4')
    page.get_by_role('button',name='Simular',exact=True).click()
    page.wait_for_function("document.querySelectorAll('.traffic-particles circle').length>0")
    page.wait_for_timeout(650)
    page.get_by_role('button',name='Pausar',exact=True).click()
    clock=page.locator('.clock-value').inner_text()
    page.wait_for_timeout(350);assert page.locator('.clock-value').inner_text()==clock
    # local persistence no loss of original scenario
    page.wait_for_timeout(600)
    stored=page.evaluate("JSON.parse(localStorage.getItem('archforge.workspace.v2'))")
    assert len(stored['projects'][0]['scenarios'])>=2
    current=[s for s in stored['projects'][0]['scenarios'] if s['id']==stored['activeScenarioId']][0]
    assert len(current['model']['faults'])==2
    page.reload()
    page.locator('.project-card-main').first.click()
    nav.get_by_text('Análisis y pruebas',exact=True).click()
    page.locator('.canvas-head h1').get_by_text('Circuit breaker recovery').wait_for()
    nav.get_by_role('button',name='Laboratorios',exact=True).click()
    dialog=page.locator('dialog[open]')
    dialog.locator('.lab-preset').filter(has_text='Primario y réplicas de lectura').get_by_role('button',name='Crear escenario de laboratorio').click()
    page.locator('.canvas-head h1').get_by_text('Database primary & read replicas').wait_for()
    page.get_by_role('button',name='Avanzar 1 segundo').click();page.get_by_role('button',name='Avanzar 1 segundo').click()
    page.locator('.edge-replay-label').first.wait_for()
    page.screenshot(path=str(output/'archforge-replica78.png'))
    nav.get_by_role('button',name='Laboratorios',exact=True).click()
    dialog=page.locator('dialog[open]')
    dialog.locator('.lab-preset').filter(has_text='Sharding y partición caliente').get_by_role('button',name='Crear escenario de laboratorio').click()
    page.locator('.canvas-head h1').get_by_text('Sharding & hot partition').wait_for()
    assert page.locator('.edge-policy-label').count()==3
    assert not errors,errors
    print('PASS desktop labs, scheduled faults, experiment, trace/impact, config download, playback, persistence, replica replay and sharding')
    mobile=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,device_scale_factor=1)
    mobile.goto('http://127.0.0.1:5173/')
    mobile.get_by_role('button',name='Cambiar idioma').click(timeout=20000)
    mobile.get_by_role('button',name='Create example',exact=True).click()
    mobile.locator('dialog[open]').get_by_role('button',name='Create and open').click()
    mobile.get_by_role('button',name='Open project menu',exact=True).click()
    mobile.locator('nav.project-menu').get_by_text('Analysis and testing',exact=True).click()
    mobile.locator('nav.project-menu').get_by_role('button',name='Labs',exact=True).click()
    md=mobile.locator('dialog[open]');md.get_by_role('heading',name='Load balancing & failover').wait_for()
    bounds=md.bounding_box();assert bounds['x']>=0 and bounds['x']+bounds['width']<=391 and bounds['y']>=0 and bounds['y']+bounds['height']<=845,bounds
    mobile.screenshot(path=str(output/'archforge-mobile78.png'))
    print('PASS mobile EN lab dialog',bounds)
    browser.close()
