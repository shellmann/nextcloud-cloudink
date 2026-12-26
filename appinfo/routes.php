<?php

declare(strict_types=1);

return [
	'routes' => [
		['name' => 'page#index', 'url' => '/', 'verb' => 'GET'],
		// Deep links into the single-page app (Vue Router history mode)
		['name' => 'page#index', 'url' => '/day/{date}', 'verb' => 'GET', 'postfix' => 'day'],
		['name' => 'page#index', 'url' => '/journal', 'verb' => 'GET', 'postfix' => 'journal'],
		['name' => 'page#index', 'url' => '/calendar', 'verb' => 'GET', 'postfix' => 'calendar'],
		['name' => 'page#index', 'url' => '/photos', 'verb' => 'GET', 'postfix' => 'photos'],
		['name' => 'page#index', 'url' => '/on-this-day', 'verb' => 'GET', 'postfix' => 'onthisday'],
		['name' => 'page#index', 'url' => '/search', 'verb' => 'GET', 'postfix' => 'search'],
		['name' => 'page#index', 'url' => '/settings', 'verb' => 'GET', 'postfix' => 'settings'],
		['name' => 'page#index', 'url' => '/statistics', 'verb' => 'GET', 'postfix' => 'statistics'],
		['name' => 'page#index', 'url' => '/map', 'verb' => 'GET', 'postfix' => 'map'],
		['name' => 'page#index', 'url' => '/one-day', 'verb' => 'GET', 'postfix' => 'oneday'],

		['name' => 'entry#index', 'url' => '/api/entries', 'verb' => 'GET'],
		['name' => 'journal#index', 'url' => '/api/journal', 'verb' => 'GET'],
		['name' => 'journal#days', 'url' => '/api/journal/days', 'verb' => 'GET'],
		['name' => 'settings#update', 'url' => '/api/settings', 'verb' => 'PUT'],
		['name' => 'entry#search', 'url' => '/api/search', 'verb' => 'POST'],
		['name' => 'entry#moods', 'url' => '/api/moods', 'verb' => 'GET'],
		['name' => 'entry#anniversary', 'url' => '/api/anniversary', 'verb' => 'GET'],
		['name' => 'export#index', 'url' => '/api/export', 'verb' => 'GET'],
		['name' => 'export#zip', 'url' => '/api/export/zip', 'verb' => 'GET'],
		['name' => 'import#create', 'url' => '/api/import', 'verb' => 'POST'],
		['name' => 'photo#day', 'url' => '/api/entries/{date}/day-photos', 'verb' => 'GET', 'requirements' => ['date' => '\d{4}-\d{2}-\d{2}']],
		['name' => 'photo#onThisDay', 'url' => '/api/entries/{date}/photos', 'verb' => 'GET', 'requirements' => ['date' => '\d{4}-\d{2}-\d{2}']],
		['name' => 'attachment#index', 'url' => '/api/entries/{date}/attachments', 'verb' => 'GET', 'requirements' => ['date' => '\d{4}-\d{2}-\d{2}']],
		['name' => 'attachment#create', 'url' => '/api/entries/{date}/attachments', 'verb' => 'POST', 'requirements' => ['date' => '\d{4}-\d{2}-\d{2}']],
		['name' => 'attachment#destroy', 'url' => '/api/entries/{date}/attachments/{id}', 'verb' => 'DELETE', 'requirements' => ['date' => '\d{4}-\d{2}-\d{2}', 'id' => '\d+']],
		['name' => 'place#index', 'url' => '/api/places', 'verb' => 'GET'],
		['name' => 'place#name', 'url' => '/api/place-name', 'verb' => 'POST'],
		['name' => 'place#position', 'url' => '/api/place-position', 'verb' => 'POST'],
		['name' => 'place#weather', 'url' => '/api/entries/{date}/weather', 'verb' => 'POST', 'requirements' => ['date' => '\d{4}-\d{2}-\d{2}']],
		['name' => 'day#show', 'url' => '/api/entries/{date}/day', 'verb' => 'GET', 'requirements' => ['date' => '\d{4}-\d{2}-\d{2}']],
		['name' => 'entry#summary', 'url' => '/api/summary', 'verb' => 'GET'],
		['name' => 'entry#onThisDay', 'url' => '/api/entries/{date}/on-this-day', 'verb' => 'GET', 'requirements' => ['date' => '\d{4}-\d{2}-\d{2}']],
		['name' => 'entry#show', 'url' => '/api/entries/{date}', 'verb' => 'GET', 'requirements' => ['date' => '\d{4}-\d{2}-\d{2}']],
		['name' => 'entry#update', 'url' => '/api/entries/{date}', 'verb' => 'PUT', 'requirements' => ['date' => '\d{4}-\d{2}-\d{2}']],
		['name' => 'entry#destroy', 'url' => '/api/entries/{date}', 'verb' => 'DELETE', 'requirements' => ['date' => '\d{4}-\d{2}-\d{2}']],
	],
];
