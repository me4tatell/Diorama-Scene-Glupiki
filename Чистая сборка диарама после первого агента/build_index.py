import io

src = io.open('/home/user/uploads/scene.html', encoding='utf-8').read()
orig_len = len(src)

def rep(s, old, new, cnt=1):
    n = s.count(old)
    assert n == cnt, 'anchor x%d (want %d): %r' % (n, cnt, old[:90])
    return s.replace(old, new)

s = src

# 1. camera per Blender composition (image-5)
s = rep(s, 'new Xt(35,1.5,.1,230)', 'new Xt(39.728,1.5,.1,230)')
s = rep(s, 'x.position.set(0,4.1,19.8),x.lookAt(0,2.3,-8)',
         'x.position.set(-0.2507,1.499,12.8158),x.lookAt(1.4645,0.86,-7.1003)')

# 2. default focus 10 m
s = rep(s, 'focusDistance:23.5', 'focusDistance:10')
s = rep(s, 'focus:23.5,focusWidth:10', 'focus:10,focusWidth:11')
s = rep(s, '<output id="focus-value">23.5 м</output>', '<output id="focus-value">10.0 м</output>')
s = rep(s, 'id="focus" type="range" min="5" max="95" step="0.5" value="23.5"',
         'id="focus" type="range" min="5" max="95" step="0.5" value="10"')
s = rep(s, 'id="focus-summary">Резко: 18.5–28.5 м</span>',
         'id="focus-summary">Резко: 4.5–15.5 м</span>')

# 3. no grass under the blanket (ellipse)
s = rep(s, 'u>yo(h)-.03)continue;',
         'u>yo(h)-.03)continue;{let Bx=h-3.387,Bz=u-3.55;if(Bx*Bx/1.4161+Bz*Bz/1.96<1)continue;}')

# 4. GLB export: live scene, no disposal
s = rep(s, 'i=sc(),_r(i,Me),i.grassGroup.visible=Me.grass,', 'i=Pt,')
s = rep(s, 'parseAsync(bu(i),', 'parseAsync(i.scene,')
s = rep(s, 'finally{if(i){let e=new Set,t=new Set;i.scene.traverse(n=>{n.isMesh&&(e.add(n.geometry),t.add(n.material))}),e.forEach(n=>n.dispose()),t.forEach(n=>n.dispose())}',
         'finally{')

# 5. app handles — INSIDE async $0 (at its very end, after boot completes)
old_tail = 'zi(),$n(),ki(),requestAnimationFrame(dc)}$0().catch(Iu);})();'
new_tail = ('zi(),$n(),ki(),requestAnimationFrame(dc);'
            'try{window.__app={scene:Pt.scene,camera:Pt.camera,'
            'renderer:Vt,composer:an,settings:Me,apply:$n,resize:ki,toast:yi,'
            'yo:yo,yr:yr,grassGroup:Pt.grassGroup,pond:Pt.pond};'
            '}catch(e){console.error("app handles",e)}'
            '}$0().catch(Iu);})();')
s = rep(s, old_tail, new_tail)

# 6. hints and captions
s = rep(s, 'КАМЕРА ЗАФИКСИРОВАНА', 'КОЛЕСО — МАСШТАБ · ПЕРЕТАСКИВАНИЕ — ОБЗОР')
s = rep(s, 'Свет и глубина резкости · камера фиксирована', 'Пикник у воды · композиция из Blender')
s = rep(s, 'H — интерфейс · пробел — пауза', 'H — интерфейс · пробел — пауза · «⚙ Настройки» справа')

# 7. panel-as-drawer CSS + toggle button styles
css = (
    '\n<style>\n'
    'main{grid-template-columns:minmax(0,1fr)!important}\n'
    'aside#panel{position:fixed!important;top:0;right:0;height:100vh;width:min(332px,94vw);'
    'overflow-y:auto;overflow-x:hidden;background:rgba(14,22,17,.96);backdrop-filter:blur(10px);'
    'padding:24px 20px 48px;max-height:none!important;z-index:40;transform:translateX(107%);'
    'transition:transform .32s cubic-bezier(.2,.8,.2,1);box-shadow:-16px 0 48px rgba(0,0,0,.45)}\n'
    'body.panel-open aside#panel{transform:translateX(0)}\n'
    '#panel-toggle{position:fixed;right:16px;top:104px;z-index:45;border:1px solid #39473b;'
    'background:rgba(36,49,40,.92);color:#e2e9df;border-radius:20px;padding:9px 16px;font-size:13px;'
    'cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.35);backdrop-filter:blur(6px);'
    'transition:background .2s,transform .2s}\n'
    '#panel-toggle:hover{background:#344736}\n'
    '#panel-toggle:active{transform:translateY(1px)}\n'
    'body.clean #panel-toggle{display:none}\n'
    '@media(max-width:1000px){main{grid-template-columns:minmax(0,1fr)!important}'
    'aside#panel{width:min(332px,100vw)}}\n'
    '</style>\n</head>'
)
s = rep(s, '</head>', css)

# 8. importmap + placement module
tail = (
    '\n<script type="importmap">\n'
    '{"imports":{"three":"/scene/vendor/three/three.module.js","three/addons/":"/scene/vendor/examples/jsm/"}}\n'
    '</script>\n'
    '<script type="module" src="/scene/inject.js?v=11"></script>\n'
    '</body>'
)
s = rep(s, '</body>', tail)

# 9. облачная подсветка снизу — в лазурный тон неба (было фиолетоватое)
s = rep(s,
    'i.materials.cloud.emissive.set("#91bcf1"),i.materials.cloud.emissiveIntensity=mt.lerp(.015,.28,n)',
    'i.materials.cloud.emissive.set("#9ad4f7"),i.materials.cloud.emissiveIntensity=mt.lerp(.07,.36,n)')

io.open('/home/user/scene/index.html', 'w', encoding='utf-8').write(s)
print('written /home/user/scene/index.html:', len(s), 'chars (was', orig_len, ')')
