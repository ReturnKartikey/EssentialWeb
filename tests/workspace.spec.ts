import { test, expect } from '@playwright/test';

function createTinyWavBuffer(durationSec = 1, sampleRate = 8000): Buffer {
  const numSamples = durationSec * sampleRate;
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 16000);
    buffer.writeInt16LE(sample, 44 + i * 2);
  }
  return buffer;
}

test.describe('Essential Space Workspace E2E Flows', () => {
  test('Demo sign-in, decluttered chrome, deep-link URLs + Back/Forward, optimistic capture, real audio waveform, and Sync Queue inspector', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    // 1. Unauthenticated access redirects to /login; click Try demo mode
    await page.goto('/');
    await expect(page).toHaveURL(/\/login/);
    await page.getByRole('button', { name: /Try demo mode/i }).click();

    await expect(page.getByRole('heading', { name: 'COLLECTIONS' })).toBeVisible();
    await expect(page.getByText('Trips & Goa').first()).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    // 2. Verify decluttered top chrome on Library: + Capture & Select present, no permanent Sync/Trash/Settings pills
    const topCaptureBtn = page.getByRole('banner').getByRole('button', { name: /Capture/i });
    await expect(topCaptureBtn).toBeVisible();
    await expect(page.getByRole('button', { name: 'Select' })).toBeVisible();
    await expect(page.getByTitle('Synchronize with Nothing Cloud now')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Open Settings' })).toHaveCount(0);

    // 3. Switch via FloatingDock to For You -> URL updates to ?view=for_you
    await page.getByRole('button', { name: 'For you' }).click();
    await expect(page).toHaveURL(/\?view=for_you/);
    await expect(page.getByText(/You have \d+ events?/i)).toBeVisible();

    // 4. Open Profile -> verify Settings, Trash, and Cloud Sync live inside Profile
    await page.getByRole('button', { name: 'Profile' }).click();
    await expect(page).toHaveURL(/\?view=profile/);
    await expect(page.getByText('Cloud sync')).toBeVisible();
    await expect(page.getByRole('button', { name: /Trash & cleanup/i })).toBeVisible();

    // 5. Open Settings & check Export/Reminders + Audio Cache
    await page.getByRole('button', { name: /Settings & Sync/i }).click();
    await expect(page).toHaveURL(/\?view=settings/);
    await expect(page.getByText('SYNC & STORAGE')).toBeVisible();
    await expect(page.getByText('EXPORT & REMINDERS')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Markdown (.md)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'JSON (.json)' })).toBeVisible();
    await page.getByRole('button', { name: /Cache & analyze audio/i }).click();
    await expect(page.getByText(/Done · \d+ waveforms/i)).toBeVisible();

    // 6. Browser Back -> Profile -> browser Back -> For You -> Events view check
    await page.goBack();
    await expect(page).toHaveURL(/\?view=profile/);
    await page.goBack();
    await expect(page).toHaveURL(/\?view=for_you/);
    await page.getByRole('button', { name: 'View all events' }).click();
    await expect(page).toHaveURL(/\?view=events/);
    await expect(page.getByRole('link', { name: /Open in Maps/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /\.ics/i })).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\?view=for_you/);

    // 7. Search filters (Has Location) match Home Festival
    await page.getByRole('button', { name: 'Search' }).click();
    const searchDialog = page.getByRole('dialog', { name: 'Global Search' });
    await searchDialog.getByRole('button', { name: 'Has Location' }).click();
    await expect(searchDialog.getByText('Home Festival')).toBeVisible();
    await searchDialog.getByRole('button', { name: 'Close search' }).click();

    // Return to Library
    await page.getByRole('button', { name: 'Library' }).click();
    await expect(page).toHaveURL(/\/$/);

    // 8. Collection detail view inside Trips & Goa
    await page.getByText('Trips & Goa').first().click();
    await expect(page).toHaveURL(/\?view=collection&id=/);
    await expect(page.getByRole('textbox', { name: 'Collection name' })).toHaveValue('Trips & Goa');
    await expect(page.getByRole('button', { name: /Export/i })).toBeVisible();
    await page.getByRole('button', { name: 'Back to Library' }).click();
    await expect(page).toHaveURL(/\/$/);

    // 9. Preserve active Library filter + scroll position across NoteDetailView round-trip
    await page.getByRole('tab', { name: /Notes/i }).click();
    await expect(page.getByRole('tab', { name: /Notes/i })).toHaveAttribute('aria-selected', 'true');
    await page.getByText('Spatial Grid & Dot-Matrix Semantics').first().click();
    await expect(page.getByText('MAIN THEMES')).toBeVisible();
    await expect(page.getByText('Motion Curves')).toBeVisible();
    await expect(page.getByRole('button', { name: /Re-analyze AI/i })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download capture' })).toBeVisible();
    await page.getByRole('button', { name: 'Move capture to trash' }).click();
    const trashDialog = page.getByRole('dialog', { name: 'Move capture to Trash?' });
    await expect(trashDialog).toBeVisible();
    const trashBox = await trashDialog.boundingBox();
    expect(trashBox).not.toBeNull();
    expect(trashBox!.y).toBe(0);
    await trashDialog.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Back to list' }).click();
    await expect(page.getByRole('tab', { name: /Notes/i })).toHaveAttribute('aria-selected', 'true');

    // Return to All and verify scroll position restores via requestAnimationFrame on Back
    await page.getByRole('tab', { name: /^All$/i }).click();
    await page.evaluate(() => window.scrollTo(0, 280));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(200);
    await page.getByText('Spatial Grid & Dot-Matrix Semantics').first().click();
    await expect(page.getByText('MAIN THEMES')).toBeVisible();
    await page.getByRole('button', { name: 'Back to list' }).click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(200);

    // 10. Optimistic Capture closes immediately and appears in Library
    await topCaptureBtn.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByLabel('Title').fill('Playwright Verified Note');
    await page.getByLabel('Notes / Details').fill('Saved optimistically into Dexie without waiting.');
    await page.getByRole('button', { name: /^Save$/i }).click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Playwright Verified Note')).toBeVisible();

    // 11. Real Audio Duration & Waveform Peaks on upload + optional context photo -> seekable slider
    await topCaptureBtn.click();
    const captureDialog = page.getByRole('dialog');
    await captureDialog.getByRole('tab', { name: /Voice/i }).click();
    await expect(captureDialog.getByText(/Attach context photo/i)).toBeVisible();
    const wavBuf = createTinyWavBuffer(2, 8000); // exact 2-second WAV
    await captureDialog.locator('input[type="file"][accept="audio/*"]').setInputFiles({
      name: 'voice-check.wav',
      mimeType: 'audio/wav',
      buffer: wavBuf,
    });
    await expect(captureDialog.getByText('00:02', { exact: true })).toBeVisible();
    await captureDialog.getByLabel('Title').fill('Real Audio Waveform Memo');
    await captureDialog.getByRole('button', { name: /^Save$/i }).click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByText('Real Audio Waveform Memo').first().click();
    await expect(page).toHaveURL(/\?view=note&id=/);
    const waveSlider = page.getByRole('slider', { name: /Seek voice recording waveform/i });
    await expect(waveSlider).toBeVisible();
    await expect(waveSlider).toHaveAttribute('aria-valuetext', '00:00 of 00:02');

    // Refresh preserves exact deep-linked note view
    await page.reload();
    await expect(page).toHaveURL(/\?view=note&id=/);
    await expect(page.getByRole('textbox', { name: 'Capture title' })).toHaveValue('Real Audio Waveform Memo');

    // Zero console errors across entire flow
    expect(consoleErrors).toEqual([]);
  });

  test('Mobile 360x800 layout fits without horizontal overflow or squished FloatingDock', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/');
    await expect(page).toHaveURL(/\/login/);
    await page.getByRole('button', { name: /Try demo mode/i }).click();
    await expect(page.getByRole('heading', { name: 'COLLECTIONS' })).toBeVisible();

    const assertNoOverflowAndCleanDock = async (label: string) => {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow, `Expected zero horizontal overflow on ${label}`).toBeLessThanOrEqual(0);

      const profileBox = await page.getByRole('button', { name: 'Profile', exact: true }).boundingBox();
      const searchBox = await page.getByRole('button', { name: 'Search', exact: true }).boundingBox();
      const forYouBox = await page.getByRole('button', { name: 'For you', exact: true }).boundingBox();
      const libraryBox = await page.getByRole('button', { name: 'Library', exact: true }).boundingBox();

      expect(profileBox).not.toBeNull();
      expect(searchBox).not.toBeNull();
      expect(forYouBox).not.toBeNull();
      expect(libraryBox).not.toBeNull();

      expect(Math.abs(profileBox!.width - profileBox!.height)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(searchBox!.width - searchBox!.height)).toBeLessThanOrEqual(1.5);
      expect(forYouBox!.x + forYouBox!.width).toBeLessThanOrEqual(libraryBox!.x + 1);
    };

    await assertNoOverflowAndCleanDock('Library');

    await page.getByRole('button', { name: 'For you' }).click();
    await expect(page.getByText(/You have \d+ events?/i)).toBeVisible();
    await assertNoOverflowAndCleanDock('For you');

    await page.getByRole('button', { name: 'Profile', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible();
    await assertNoOverflowAndCleanDock('Profile');

    // Open Trash & verify clean alignment and zero overflow
    await page.getByRole('button', { name: /Trash & cleanup/i }).click();
    await expect(page.getByRole('heading', { name: 'Trash' })).toBeVisible();
    await assertNoOverflowAndCleanDock('Trash');
    await page.getByRole('button', { name: 'Back to workspace' }).click();

    // Open Essential Web Privacy & verify clean alignment and zero overflow
    await page.getByRole('button', { name: /Essential Web Privacy/i }).click();
    await expect(page.getByRole('heading', { name: 'Essential Web Privacy' })).toBeVisible();
    await assertNoOverflowAndCleanDock('Essential Web Privacy');

    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const searchDialog = page.getByRole('dialog', { name: 'Global Search' });
    await expect(searchDialog).toBeVisible();
    const searchOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(searchOverflow).toBeLessThanOrEqual(0);
    await searchDialog.getByRole('button', { name: 'Close search' }).click();
  });

  test('2FA OTP auto-submits immediately after entering the 6th digit', async ({ page }) => {
    await page.goto('/login');
    await page.getByPlaceholder('Email').fill('a@gmail.com');
    await page.getByPlaceholder('Password').fill('a');
    await page.getByRole('button', { name: /^Sign in$/i }).click();

    await expect(page.getByRole('heading', { name: 'Verify identity' })).toBeVisible();
    for (let i = 0; i < 6; i++) {
      await page.getByLabel(`Verification digit ${i + 1}`).fill('1');
    }

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'COLLECTIONS' })).toBeVisible();
  });
});
