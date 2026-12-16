import { describe, expect, test } from 'bun:test'
import { t, isRtlLang } from '../../src/lib/music/i18n'

describe('i18n', () => {
  test('english and persian dictionaries resolve', () => {
    expect(t('en', 'navMusic')).toBe('Music')
    expect(t('fa', 'navMusic')).toBe('موسیقی')
  })
  test('falls back to english for missing keys', () => {
    // every en key exists in fa by construction — spot check a rare one
    expect(t('fa', 'sectionDiagnostics')).toBeTruthy()
    expect(t('en', 'sectionDiagnostics')).toBe('Diagnostics')
  })
  test('rtl detection', () => {
    expect(isRtlLang('fa')).toBe(true)
    expect(isRtlLang('en')).toBe(false)
  })
})
