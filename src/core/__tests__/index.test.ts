import * as core from '..';

describe('barrel', () => {
  it('exports the public API', () => {
    for (const name of [
      'computeDashboard',
      'computeSchedule',
      'computeLearnedFactor',
      'computeWeatherFactor',
      'detectRainCredit',
      'evaluateAlerts',
      'templateAlertCopy',
      'buildAlerts',
      'derivePlantMood',
      'moodLabel',
      'composeBriefInput',
      'templateBrief',
      'getSeason',
      'localDate',
      'addDays',
      'diffLocalDays',
      'addDaysToDate',
      'cToF',
      'formatTemp',
      'formatTempRange',
      'formatMm',
      'formatKmh',
      'fallbackProfileValues',
    ]) {
      expect(typeof (core as Record<string, unknown>)[name]).toBe('function');
    }
  });
});
