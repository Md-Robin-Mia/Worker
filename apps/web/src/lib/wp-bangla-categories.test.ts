import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterBanglaWordPressCategories,
  isBanglaWordPressCategory,
} from '@newswork/shared';

test('isBanglaWordPressCategory accepts pure Bangla labels and rejects English or mixed labels', () => {
  assert.equal(isBanglaWordPressCategory('জাতীয়'), true);
  assert.equal(isBanglaWordPressCategory('আন্তর্জাতিক'), true);
  assert.equal(isBanglaWordPressCategory('বিনোদন ও সংস্কৃতি'), true);
  assert.equal(isBanglaWordPressCategory('সারাদেশ-২৪'), true);

  assert.equal(isBanglaWordPressCategory('National'), false);
  assert.equal(isBanglaWordPressCategory('Uncategorized'), false);
  assert.equal(isBanglaWordPressCategory('Economy & Business'), false);
  assert.equal(isBanglaWordPressCategory('National (জাতীয়)'), false);
  assert.equal(isBanglaWordPressCategory('তথ্য ও ICT'), false);
  assert.equal(isBanglaWordPressCategory(''), false);
  assert.equal(isBanglaWordPressCategory('   '), false);
});

test('filterBanglaWordPressCategories preserves Bangla order and strips non-Bangla entries', () => {
  const input = [
    'Uncategorized',
    'জাতীয়',
    'National',
    'আন্তর্জাতিক',
    'Sports',
    'খেলাধুলা',
    'National (জাতীয়)',
    'বিনোদন &amp; সংস্কৃতি',
  ];
  assert.deepEqual(filterBanglaWordPressCategories(input), [
    'জাতীয়',
    'আন্তর্জাতিক',
    'খেলাধুলা',
    'বিনোদন &amp; সংস্কৃতি',
  ]);
  assert.deepEqual(filterBanglaWordPressCategories(undefined), []);
  assert.deepEqual(filterBanglaWordPressCategories(null), []);
});
