"""Independent local ZIP/XML check; this does not render or open PowerPoint."""
import json, posixpath, sys, zipfile, xml.etree.ElementTree as ET
from pathlib import Path
NS={'a':'http://schemas.openxmlformats.org/drawingml/2006/main','p':'http://schemas.openxmlformats.org/presentationml/2006/main'}
for arg in sys.argv[1:]:
    path=Path(arg)
    spec=json.loads(path.with_suffix('.spec.json').read_text())
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        parsed={n:ET.fromstring(z.read(n)) for n in z.namelist() if n.endswith(('.xml','.rels'))}
        for name, root in parsed.items():
            if name.endswith('.rels'):
                base=posixpath.dirname(posixpath.dirname(name))
                for rel in root:
                    if rel.get('TargetMode')!='External':
                        target=rel.get('Target')
                        resolved=target.lstrip('/') if target.startswith('/') else posixpath.normpath(posixpath.join(base,target))
                        assert resolved in z.namelist(), (name,resolved)
        presentation=parsed['ppt/presentation.xml']
        assert len(presentation.find('p:sldIdLst',NS))==len(spec['slides'])
        for slide in spec['slides']:
            root=parsed[f"ppt/slides/slide{slide['index']}.xml"]
            text=' '.join(' '.join(n.itertext()) for n in root.findall('.//a:t',NS))
            text=' '.join(text.split())
            for expected in [slide['content']['title'],*slide['content']['body']]:
                assert ' '.join(expected.split()) in text, (slide['id'],expected)
            for transform in root.findall('.//a:xfrm',NS):
                off,ext=transform.find('a:off',NS),transform.find('a:ext',NS)
                if off is not None and ext is not None:
                    x,y=int(off.get('x')),int(off.get('y'));w,h=int(ext.get('cx')),int(ext.get('cy'))
                    assert x>=0 and y>=0 and x+w<=spec['format']['width']*914400+10 and y+h<=spec['format']['height']*914400+10
        print(json.dumps({'artifact':str(path),'slides':len(spec['slides']),'xml':'parsed','relationships':'resolved','content':'preserved','bounds':'shape transforms passed','rendered':False}))
