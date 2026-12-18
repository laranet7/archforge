#!/usr/bin/env python3
from pathlib import Path
import secrets,sys,os
target=Path(__file__).resolve().parent.parent/'.env'
if sys.argv[1:]==['--add-admin']:
    if not target.exists():sys.exit('No .env exists; run scripts/init-env.py first.')
    if any(line.startswith('ARCHFORGE_ADMIN_PASSWORD=') for line in target.read_text().splitlines()):
        sys.exit('ARCHFORGE_ADMIN_PASSWORD already exists; no changes made.')
    with target.open('a',encoding='utf-8') as file:
        file.write(f'\nARCHFORGE_ADMIN_PASSWORD={secrets.token_hex(24)}\n')
    print('Administrator bootstrap password appended to .env. Existing database credentials unchanged.')
    sys.exit(0)
if len(sys.argv)>1:sys.exit('Usage: scripts/init-env.py [--add-admin]')
try:
    fd=os.open(target,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
except FileExistsError:
    sys.exit('.env already exists; no changes made. For upgrade use --add-admin.')
with os.fdopen(fd,'w',encoding='utf-8') as file:
    file.write(f'ARCHFORGE_PORT=8190\nPOSTGRES_PASSWORD={secrets.token_hex(32)}\nARCHFORGE_ADMIN_PASSWORD={secrets.token_hex(24)}\n')
print('Created .env. Do not commit or share it. First sign-in: admin / ARCHFORGE_ADMIN_PASSWORD from .env.')
