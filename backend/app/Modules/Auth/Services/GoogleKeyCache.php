<?php

namespace App\Modules\Auth\Services;

use Google\Auth\Cache\MemoryCacheItemPool;
use Psr\Cache\CacheItemInterface;
use Psr\Cache\CacheItemPoolInterface;

/** Primes the Google SDK cache with one already downloaded, trusted Google JWK. */
final class GoogleKeyCache implements CacheItemPoolInterface
{
    private MemoryCacheItemPool $cache;

    public function __construct(private array $candidate)
    {
        $this->cache = new MemoryCacheItemPool;
    }

    public function getItem(string $key): CacheItemInterface
    {
        $item = $this->cache->getItem($key);
        if (! $item->isHit()) {
            $item->set([JavaGoogleJwt::KEY_ID => $this->candidate]);
            $this->cache->save($item);
        }

        return $item;
    }

    public function getItems(array $keys = []): iterable
    {
        foreach ($keys as $key) {
            yield $key => $this->getItem($key);
        }
    }

    public function hasItem(string $key): bool
    {
        return $this->cache->hasItem($key);
    }

    public function clear(): bool
    {
        return $this->cache->clear();
    }

    public function deleteItem(string $key): bool
    {
        return $this->cache->deleteItem($key);
    }

    public function deleteItems(array $keys): bool
    {
        return $this->cache->deleteItems($keys);
    }

    public function save(CacheItemInterface $item): bool
    {
        return $this->cache->save($item);
    }

    public function saveDeferred(CacheItemInterface $item): bool
    {
        return $this->cache->saveDeferred($item);
    }

    public function commit(): bool
    {
        return $this->cache->commit();
    }
}
