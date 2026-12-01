import { describe, expect, test } from 'bun:test';
import { ANALYTICS_HOST, analyticsTagForBuild } from './analyticsTag';

const measurementId = 'G-TEST123';

describe('production analytics tag', () => {
	test('includes a page-view tag that loads only on the public site', () => {
		const tag = analyticsTagForBuild('/math-marsh/', measurementId);
		expect(tag).toContain(measurementId);
		expect(tag).toContain(`location.hostname === ${JSON.stringify(ANALYTICS_HOST)}`);
		expect(tag).toContain('!window.mathMarshDesktop');
		expect(tag).toContain('allow_google_signals: false');
		expect(tag).toContain('allow_ad_personalization_signals: false');
		expect(tag).toContain(`https://www.googletagmanager.com/gtag/js?id=${measurementId}`);
		expect(tag.startsWith('<script>')).toBe(true);
		expect(tag.endsWith('</script>')).toBe(true);
	});

	test('does not track local or unconfigured web builds', () => {
		expect(analyticsTagForBuild('/math-marsh/', undefined)).toBe('');
		expect(analyticsTagForBuild('/math-marsh/', '  ')).toBe('');
	});

	test('rejects a malformed stream ID on the web build', () => {
		expect(() => analyticsTagForBuild('/math-marsh/', 'UA-12345')).toThrow('GA_MEASUREMENT_ID');
	});

	test('omits the tag from the desktop build', () => {
		expect(analyticsTagForBuild('./', measurementId)).toBe('');
	});
});
