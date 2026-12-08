// Phone wallet links: the exact "browse" link for each wallet, phone detection, and where the
// "Open in" buttons show. Formats come from each wallet's own docs (see src/lib/client/deeplink.ts).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { browseLinks, isPhone } from '../src/lib/client/deeplink';
import { OpenInWallet } from '../src/components/wallet/OpenInWallet';
import { WalletPicker } from '../src/components/wallet/WalletPicker';

const PAGE = 'https://yield0r.vercel.app/';

describe('browse links', () => {
  it('builds the exact link for each wallet, page and ref URL encoded', () => {
    expect(browseLinks(PAGE)).toEqual([
      { name: 'Phantom', href: 'https://phantom.com/ul/browse/https%3A%2F%2Fyield0r.vercel.app%2F?ref=https%3A%2F%2Fyield0r.vercel.app' },
      { name: 'Solflare', href: 'https://solflare.com/ul/v1/browse/https%3A%2F%2Fyield0r.vercel.app%2F?ref=https%3A%2F%2Fyield0r.vercel.app' },
      { name: 'Backpack', href: 'https://backpack.app/ul/v1/browse/https%3A%2F%2Fyield0r.vercel.app%2F?ref=https%3A%2F%2Fyield0r.vercel.app' },
    ]);
  });

  it('encodes a port, a path and a query in full', () => {
    const [p] = browseLinks('http://127.0.0.1:4477/a b?x=1&y=2');
    expect(p.href).toBe('https://phantom.com/ul/browse/http%3A%2F%2F127.0.0.1%3A4477%2Fa%20b%3Fx%3D1%26y%3D2?ref=http%3A%2F%2F127.0.0.1%3A4477');
  });
});

describe('phone detection', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
  const ipadOld = 'Mozilla/5.0 (iPad; CPU OS 12_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.0 Mobile/15E148 Safari/604.1';
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
  const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
  const linux = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

  it('counts iPhone, Android and iPad as a phone', () => {
    expect(isPhone(iphone, 5)).toBe(true);
    expect(isPhone(android, 5)).toBe(true);
    expect(isPhone(ipadOld, 5)).toBe(true);
  });

  it('counts an iPad that names itself a Mac, by its touch points', () => {
    expect(isPhone(mac, 5)).toBe(true);
    expect(isPhone(mac, 0)).toBe(false);
  });

  it('leaves desktops out, even a touch screen laptop', () => {
    expect(isPhone(windows, 0)).toBe(false);
    expect(isPhone(windows, 10)).toBe(false);
    expect(isPhone(linux, 0)).toBe(false);
  });
});

describe('open in wallet block', () => {
  it('shows one line and one plain link per wallet with its local logo', () => {
    const html = renderToStaticMarkup(createElement(OpenInWallet, { pageUrl: PAGE }));
    expect(html).toContain('On a phone, open yield0r inside your wallet app:');
    for (const { name, href } of browseLinks(PAGE)) {
      expect(html).toContain(`href="${href.replace(/&/g, '&amp;')}"`);
      expect(html).toContain(`Open in ${name}`);
      expect(html).toContain(`/logos/wallets/${name.toLowerCase()}.png`);
    }
    expect(html.match(/<a /g)).toHaveLength(3);
    expect(html).not.toContain('target=');
  });

  const props = { connecting: null, onConnect: () => {}, onPaste: () => {} };

  it('is absent from the server render, which says no wallet was found', () => {
    const html = renderToStaticMarkup(createElement(WalletPicker, { wallets: [], ...props }));
    expect(html).toContain('No wallet found in this browser.');
    expect(html).not.toContain('Open in');
    expect(html).toContain('Paste any address');
  });

  it('is absent when a wallet is found', () => {
    const html = renderToStaticMarkup(createElement(WalletPicker, { wallets: [{ name: 'Phantom', icon: '' }], ...props }));
    expect(html).not.toContain('Open in');
    expect(html).not.toContain('No wallet found');
    expect(html).toContain('Or paste any address');
  });
});
