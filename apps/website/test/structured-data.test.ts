import { describe, expect, it } from 'vitest';
import { jsonLd, localBusiness } from '../src/data/structured-data.ts';
import { site } from '../src/data/site.ts';

describe('Strukturierte Daten der Startseite', () => {
  const data = localBusiness() as {
    '@type': string;
    telephone: string;
    email: string;
    url: string;
    logo: string;
    address: Record<string, string>;
    sameAs: string[];
    makesOffer: { itemOffered: { name: string } }[];
  };

  it('nennt die Angaben aus dem Impressum', () => {
    expect(data['@type']).toBe('LocalBusiness');
    expect(data.telephone).toBe('+491767466069');
    expect(site.phoneHref).toBe(`tel:${data.telephone}`);
    expect(data.email).toBe('info@goldsteinpt.de');
    expect(data.address).toMatchObject({
      streetAddress: 'Balthasar-Neumann-Str. 67',
      postalCode: '70437',
      addressLocality: 'Stuttgart',
      addressCountry: 'DE',
    });
  });

  it('verweist nur auf HTTPS-Adressen der eigenen Domain und auf Instagram', () => {
    expect(data.url).toBe('https://goldsteinpt.de/');
    expect(data.logo.startsWith('https://goldsteinpt.de/')).toBe(true);
    expect(data.sameAs).toEqual(['https://www.instagram.com/goldstein.pt/']);
    expect(data.makesOffer.map((offer) => offer.itemOffered.name)).toContain('Personal Training');
  });

  it('der JSON-Block lässt sich nicht vorzeitig beenden', () => {
    const json = jsonLd({ text: '</script><script>alert(1)</script>' });
    expect(json).not.toContain('</script>');
    expect(JSON.parse(json)).toEqual({ text: '</script><script>alert(1)</script>' });
  });
});
