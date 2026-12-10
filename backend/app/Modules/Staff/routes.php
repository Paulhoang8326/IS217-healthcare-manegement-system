<?php

foreach (glob(__DIR__.'/Routes/*.php') ?: [] as $routes) {
    require $routes;
}
