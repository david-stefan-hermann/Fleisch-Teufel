import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AboutPage } from '@/features/more/AboutPage';

vi.stubGlobal('__APP_VERSION__', 'test');
vi.mock('@/app/session', () => ({ useSessionContext: () => ({ serverInfo: null }) }));
vi.mock('@/components/Page', async (importActual) => ({
  ...(await importActual<typeof import('@/components/Page')>()),
  Page: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/BrandHeader', () => ({ BrandHeader: () => null }));

afterEach(cleanup);

describe('About page', () => {
  it('names both sources of the 3D exercises with their links and licence', () => {
    render(<AboutPage />);
    expect(screen.getByText('3D-Übungen')).toBeTruthy();
    const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
    expect(href('github.com/cihataykas/talktofit-3d-exercises')).toBe(
      'https://github.com/cihataykas/talktofit-3d-exercises',
    );
    expect(href('github.com/devteamdrew/gym3d')).toBe('https://github.com/devteamdrew/gym3d');
    expect(document.body.textContent).toContain('Mustafa Cihat Aykaş');
    expect(document.body.textContent).toContain('devteamdrew');
    expect(document.body.textContent?.match(/MIT-Lizenz/g)?.length).toBeGreaterThanOrEqual(2);
  });
});
