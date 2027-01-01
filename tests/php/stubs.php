<?php

// Just enough of Nextcloud to load classes of the app outside of it

namespace OCP\AppFramework\Db {
	class Entity {
	}

	class QBMapper {
	}
}

namespace OCP\AppFramework\Utility {
	interface ITimeFactory {
		public function getTime(): int;
	}
}

namespace OCP\Security {
	interface IHasher {
		public function hash(string $message): string;
		public function verify(string $message, string $hash): bool;
	}
}

namespace OCP\Config {
	interface IUserConfig {
		public const FLAG_SENSITIVE = 1;
	}
}

namespace OCP\App {
	interface IAppManager {
		public function getAppVersion(string $appId, bool $useCache = true): string;
	}
}

namespace OCP\DB {
	class Exception extends \Exception {
		public const REASON_UNIQUE_CONSTRAINT_VIOLATION = 1;

		public function getReason(): int {
			return self::REASON_UNIQUE_CONSTRAINT_VIOLATION;
		}
	}
}

namespace OCP\DB\QueryBuilder {
	interface IQueryBuilder {
		public const PARAM_INT = 1;
	}
}

namespace OCP {
	interface IDBConnection {
		public function getQueryBuilder();
	}
}

namespace OCA\Cloudink\AppInfo {
	class Application {
		public const APP_ID = 'cloudink';
	}
}
