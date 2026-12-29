<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

/** What ReceivedRecordings::claim() answers */
final class Claim {
	private function __construct(
		public readonly ClaimState $state,
		/** With Claimed: when, release() asks for it */
		public readonly int $claimedAt = 0,
		/** With Claimed: the file an earlier request made, if it got to note it */
		public readonly ?int $earlierFile = null,
	) {
	}

	public static function claimed(int $at, ?int $earlierFile = null): self {
		return new self(ClaimState::Claimed, $at, $earlierFile);
	}

	public static function stored(): self {
		return new self(ClaimState::Stored);
	}

	public static function busy(): self {
		return new self(ClaimState::Busy);
	}
}
