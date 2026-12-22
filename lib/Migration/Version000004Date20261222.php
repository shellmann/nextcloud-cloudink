<?php

declare(strict_types=1);

namespace OCA\Cloudink\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/** v0.7.2 — the writing prompts the app put into an entry */
class Version000004Date20261222 extends SimpleMigrationStep {

	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();
		$table = $schema->getTable('cloudink_entries');
		if ($table->hasColumn('prompts')) {
			return null;
		}
		$table->addColumn('prompts', Types::TEXT, ['notnull' => false]);
		return $schema;
	}
}
