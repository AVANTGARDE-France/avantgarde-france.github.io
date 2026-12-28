#!/usr/bin/env node
// X-only public profile lookup through XActions. No account, API key or browser.
import { Scraper } from 'xactions/client';

const handle = (process.argv[2] || '').replace(/^@/, '').trim();
if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) {
  console.error('Invalid X username');
  process.exit(2);
}

try {
  const scraper = new Scraper();
  const profile = await scraper.getProfile(handle);
  if (!profile || String(profile.username || '').toLowerCase() !== handle.toLowerCase()) {
    throw new Error('XActions returned no matching public profile');
  }
  const followers = Number(profile.followersCount);
  if (!Number.isSafeInteger(followers) || followers < 0) {
    throw new Error('XActions returned an invalid followersCount');
  }
  process.stdout.write(JSON.stringify({ username: profile.username, followersCount: followers }));
} catch (error) {
  console.error(error?.message || String(error));
  process.exit(1);
}
