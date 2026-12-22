<?php

declare(strict_types=1);

namespace OCA\Cloudink\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * v0.5.0 — activities, place and weather of a day, each as JSON text, and a
 * revision counter so that a write can insist on what it has read.
 */
class Version000002Date20261221 extends SimpleMigrationStep {

	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();
		$table = $schema->getTable('cloudink_entries');
		$changed = false;
		foreach (['activities', 'place', 'weather'] as $column) {
			if (!$table->hasColumn($column)) {
				$table->addColumn($column, Types::TEXT, ['notnull' => false]);
				$changed = true;
			}
		}
		if (!$table->hasColumn('revision')) {
			$table->addColumn('revision', Types::INTEGER, ['notnull' => true, 'default' => 0]);
			$changed = true;
		}
		return $changed ? $schema : null;
	}
}
