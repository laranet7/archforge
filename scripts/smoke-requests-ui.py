"""00011 e2e smoke with deterministic local designs; start Vite at port 5173."""
import json
import os
import subprocess
from pathlib import Path
from tempfile import mkdtemp
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
fixture=json.loads(subprocess.check_output(['node','--experimental-strip-types','--input-type=module','-e',"""
import {initial,makeNode,makeEdge} from './src/domain/model.ts';
import {workspace,scenario} from './src/domain/workspace.ts';
const a=initial();a.title='API directa';a.nodes=['source','api','database'].map((k,i)=>makeNode(k,i*260,0,'n'+i));a.edges=[makeEdge('n0','n1','e0'),makeEdge('n1','n2','e1')];
const b=structuredClone(a);b.title='API con cache';b.nodes.splice(2,0,makeNode('cache',520,0,'cache'));b.nodes.at(-1).position.x=780;b.edges=[makeEdge('n0','n1','e0'),makeEdge('n1','cache','e1'),makeEdge('cache','n2','e2')];b.edges[2].data.route='miss';
const w=workspace(a,'Laboratorio','Base');w.projects[0].scenarios.push(scenario('Cache',b));console.log(JSON.stringify(w));
"""],cwd=root/'src/frontend',text=True))
out=Path(mkdtemp(prefix='archforge-request-qa-'))
print('Screenshots:',out)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox','--disable-dev-shm-usage'],headless=True)
    page=browser.new_page(viewport={'width':1600,'height':900})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("localStorage.setItem('archforge.workspace.v2', "+json.dumps(json.dumps(fixture))+");")
    page.goto('http://127.0.0.1:5173/')
    page.locator('.project-card-main').filter(has_text='Laboratorio').click()
    # Playback speed must be selectable before any run and shared across modes.
    speed=page.get_by_label('Velocidad',exact=True)
    expect(speed).to_be_visible()
    speed.select_option('0.1')
    page.get_by_role('button',name='Una petición',exact=True).click()
    expect(speed).to_have_value('0.1')
    expect(page.locator('.request-results')).to_have_count(0)
    expect(page.get_by_role('button',name='Sonidos de la simulación')).to_have_attribute('aria-pressed','false')
    page.get_by_role('button',name='Sonidos de la simulación').click()
    expect(page.get_by_role('button',name='Sonidos de la simulación')).to_have_attribute('aria-pressed','true')
    page.get_by_role('button',name='Sonidos de la simulación').click()
    page.get_by_role('button',name='Probar',exact=True).click()
    expect(page.locator('.request-results')).to_contain_text('1 / 1')
    expect(page.locator('.request-trace-head')).to_contain_text('HTTP 200')
    expect(page.locator('.request-span-list')).to_contain_text('← Respuesta')
    # Slowed outbound travel remains visible for over 1s, and changing speed does not run a new experiment.
    page.wait_for_timeout(110)
    result_before=page.locator('.request-results').inner_text()
    expect(speed).to_have_value('0.1')
    expect(page.locator('.request-particles circle').first).to_be_visible(timeout=4000)
    page.screenshot(path=str(out/'outbound.png'))
    speed.select_option('0.25')
    expect(speed).to_have_value('0.25')
    assert page.locator('.request-results').inner_text()==result_before
    page.locator('.request-playback').get_by_role('button',name='Avanzar al siguiente evento').click()
    # Click a response span, then seek slightly into it to verify the reverse packet.
    response=page.locator('.request-span').filter(has_text='← Respuesta').first
    response.click()
    slider=page.get_by_role('slider',name='Tiempo del modelo')
    slider.evaluate("(el)=>{el.value=Number(el.value)+0.5;el.dispatchEvent(new Event('input',{bubbles:true}))}")
    expect(page.locator('.request-particles circle[fill="#34d399"]').first).to_be_visible()
    page.screenshot(path=str(out/'response.png'))
    page.get_by_role('button',name='Ráfaga de peticiones',exact=True).click()
    page.get_by_role('button',name='Parámetros',exact=True).click()
    page.get_by_label('Peticiones',exact=True).fill('100')
    page.locator('.request-parameters-dialog').get_by_role('button',name='Cerrar',exact=True).last.click()
    page.get_by_role('button',name='Probar',exact=True).click()
    expect(page.locator('.request-results')).to_contain_text('100 / 100')
    page.locator('.request-trace-panel select').select_option('23')
    expect(page.locator('.request-trace-head')).to_contain_text('#23')
    page.get_by_role('button',name='Parámetros',exact=True).click()
    page.get_by_label('Caché',exact=True).select_option('warm')
    page.locator('.request-parameters-dialog').get_by_role('button',name='Cerrar',exact=True).last.click()
    expect(page.locator('.request-results')).to_have_count(0)
    page.get_by_role('button',name='Comparar escenarios',exact=True).click()
    dialog=page.locator('.request-comparison[open]')
    dialog.get_by_role('button',name='Comparar escenarios',exact=True).click()
    expect(dialog.locator('.request-compare-table')).to_be_visible(timeout=10000)
    row=dialog.locator('tr').filter(has_text='p95 (ms)')
    values=row.locator('td').all_inner_texts()
    assert float(values[2].replace(',','.'))<float(values[1].replace(',','.')),values
    page.screenshot(path=str(out/'compare.png'))
    dialog.get_by_role('button',name='Cerrar').click()
    page.get_by_role('button',name='Tráfico continuo',exact=True).click()
    expect(speed).to_have_value('0.25')
    speed.select_option('1')
    page.get_by_role('button',name='Simular',exact=True).click()
    expect(page.locator('.metrics')).to_be_visible()
    page.get_by_role('button',name='Pausar',exact=True).click()
    page.get_by_role('button',name='Cambiar idioma',exact=True).click()
    expect(page.get_by_role('button',name='Single request')).to_be_visible()
    expect(page.get_by_label('Speed',exact=True)).to_have_value('1')
    assert not errors,errors
    print('PASS one-shot, reverse packet, burst, trace, reset, comparison, continuous and language parity')
    mobile=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,device_scale_factor=1,has_touch=True)
    mobile.on('pageerror',lambda e:errors.append(str(e)))
    mobile.add_init_script("localStorage.setItem('archforge.workspace.v2', "+json.dumps(json.dumps(fixture))+");")
    mobile.goto('http://127.0.0.1:5173/')
    mobile.locator('.project-card-main').filter(has_text='Laboratorio').click()
    mobile.get_by_role('button',name='Una petición',exact=True).click()
    expect(mobile.get_by_role('button',name='Probar',exact=True)).to_be_visible()
    mobile.get_by_label('Velocidad',exact=True).select_option('0.1')
    expect(mobile.locator('.inspector.mobile-open')).to_have_count(0)
    mobile.get_by_role('button',name='Probar',exact=True).click()
    expect(mobile.locator('.request-results')).to_contain_text('1 / 1')
    expect(mobile.get_by_label('Velocidad',exact=True)).to_have_value('0.1')
    mobile.screenshot(path=str(out/'mobile.png'))
    mobile.locator('.request-playback').get_by_role('button',name='Traza individual').click()
    expect(mobile.locator('.request-trace-head')).to_contain_text('HTTP 200')
    assert not errors,errors
    print('PASS mobile request controls and trace drawer')
    browser.close()
