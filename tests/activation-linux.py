# Linux-only exercise with disposable release trees and fake services.
import pathlib, subprocess, tempfile, os
source = pathlib.Path(__file__).resolve().parents[1] / 'deploy/activate-release.sh'
with tempfile.TemporaryDirectory() as tmp:
    root = pathlib.Path(tmp)
    old, new = '111111111111', '222222222222'
    for version in (old, new):
        folder = root / 'releases' / version
        for name in ('tools/site-probe.cjs', 'server/community-site.cjs'):
            path = folder / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.touch()
    current = root / 'current'
    current.symlink_to(root / 'releases' / old)
    (root / 'db').write_text('fixture')
    script = source.read_text().replace('/opt/gray-blog', tmp).replace('/run/gray-blog-release.lock', tmp+'/lock').replace('/var/lib/gray-blog/community-site/community.sqlite', tmp+'/db')
    mocks = '''
function systemctl() { [[ $1 != start || $CASE != backup ]]; }
function node() { [[ ${!#} != release || $CASE != rollback ]]; }
function sleep() { :; }
'''
    for scenario, code, version in [('backup',1,old), ('rollback',1,old), ('success',0,new), ('repeat',0,new)]:
        run = subprocess.run(['bash','-s','--',new], input=mocks+script, text=True, env=dict(os.environ,CASE=scenario))
        assert run.returncode==code and current.resolve().name==version, scenario
        print(scenario, 'passed')
