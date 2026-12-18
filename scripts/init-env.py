#!/usr/bin/env python3
from pathlib import Path
import secrets,sys,os
target=Path(__file__).resolve().parent.parent/'.env'
try:
    fd=os.open(target,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
except FileExistsError:
    sys.exit('.env already exists; no changes made.')
with os.fdopen(fd,'w',encoding='utf-8') as file:
    file.write(f'ARCHFORGE_PORT=8190\nPOSTGRES_PASSWORD={secrets.token_hex(32)}\n')
print('Created .env. Do not commit or share it.')
