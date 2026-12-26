<?php
chdir(__DIR__.'/site');
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$manifest=$app->make(Statamic\Addons\Manifest::class);
$p=json_decode(file_get_contents('../addon/composer.json'),true);
$p['version']='dev-main';
$method = new ReflectionMethod($manifest, 'formatPackage');
$list=$manifest->addons()->all();
$list[$p['name']]=$method->invoke($manifest,$p);
file_put_contents('bootstrap/cache/addons.php','<?php return '.var_export($list,true).';');
