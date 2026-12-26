#!/bin/sh
set -eu
# Run inside a new empty lab containing only the supplied scripts.
for dir in addon site engine work; do
  if [ -e "$dir" ]; then echo "Use a fresh lab directory." >&2; exit 1; fi
done
pinned_checkout() {
  git init -q "$2"
  git -C "$2" remote add origin "https://github.com/$1.git"
  git -C "$2" fetch -q --depth=1 origin "$3"
  git -C "$2" checkout -q --detach FETCH_HEAD
  test "$(git -C "$2" rev-parse HEAD)" = "$3"
}
pinned_checkout UAMS-Web/aether-campus-wayfinding addon 691462d4682c9ed03e50e829c6193887cf6795b8
pinned_checkout statamic/statamic site 578c6afabf4865a6168e729e66dd4617b4ffd2a2
pinned_checkout UAMS-Web/aether-campus-wayfinding-app work "${APP_REV:-a320f933fbc5fefa210550802849a16a06a05fbe}"
(cd addon && composer install --prefer-dist --no-progress --no-interaction --no-scripts)
ln -s ../addon/vendor site/vendor
cp -R addon/tests/Fixtures/fieldsets/. site/resources/fieldsets/
touch site/database/database.sqlite
python3 - <<'PY'
from pathlib import Path
import base64, secrets
p=Path('site/bootstrap/providers.php')
p.write_text(p.read_text().replace('return [',r'''return [
    UAMSWeb\Aether\CampusWayfinding\ServiceProvider::class,'''))
p=Path('site/bootstrap/app.php')
p.write_text(p.read_text().replace('<?php',r'''<?php
$loader = require __DIR__."/../vendor/autoload.php";
$loader->addPsr4("App\\",__DIR__."/../app/");''',1))
p=Path('site/.env')
p.write_text('APP_KEY=base64:'+base64.b64encode(secrets.token_bytes(32)).decode()+'\n'+f"""APP_NAME=Linden
APP_ENV=local
APP_DEBUG=false
APP_URL=http://127.0.0.1:4192
SESSION_DRIVER=file
CACHE_STORE=file
QUEUE_CONNECTION=sync
DB_CONNECTION=sqlite
MAIL_MAILER=log
STATAMIC_PRO_ENABLED=false
AETHER_CAMPUS_WAYFINDING_ROUTING_PATHS="{Path('site/walkways.geojson').resolve()}"
AETHER_CAMPUS_WAYFINDING_ROUTING_SNAP_DISTANCE=5
AETHER_CAMPUS_WAYFINDING_ROUTING_RATE_LIMIT=180
""")
PY
php register.php
python3 campus.py seed
(cd work/examples/walk && npm ci --no-audit --no-fund && AETHER_API='http://127.0.0.1:4191/!/aether-campus-wayfinding/' npm run build)
(cd site && php artisan route:list --path=aether-campus-wayfinding)
