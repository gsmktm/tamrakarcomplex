-- Checkout quantity parser regression tests.
-- Run only in a disposable/local Supabase database with: supabase test db
BEGIN;
SELECT plan(11);

SELECT is(public.parse_checkout_quantity('1'::jsonb), 1, 'accepts quantity 1');
SELECT is(public.parse_checkout_quantity('10'::jsonb), 10, 'accepts maximum quantity 10');
SELECT throws_ok($$ SELECT public.parse_checkout_quantity('0'::jsonb) $$, '22023', 'invalid_checkout_quantity', 'rejects zero');
SELECT throws_ok($$ SELECT public.parse_checkout_quantity('-1'::jsonb) $$, '22023', 'invalid_checkout_quantity', 'rejects negative quantity');
SELECT throws_ok($$ SELECT public.parse_checkout_quantity('1.5'::jsonb) $$, '22023', 'invalid_checkout_quantity', 'rejects fractional quantity');
SELECT throws_ok($$ SELECT public.parse_checkout_quantity('11'::jsonb) $$, '22023', 'invalid_checkout_quantity', 'rejects quantity above limit');
SELECT throws_ok($$ SELECT public.parse_checkout_quantity('"2"'::jsonb) $$, '22023', 'invalid_checkout_quantity', 'rejects numeric strings');
SELECT throws_ok($$ SELECT public.parse_checkout_quantity('null'::jsonb) $$, '22023', 'invalid_checkout_quantity', 'rejects JSON null');
SELECT throws_ok($$ SELECT public.parse_checkout_quantity(NULL::jsonb) $$, '22023', 'invalid_checkout_quantity', 'rejects missing quantity');
SELECT throws_ok($$ SELECT public.parse_checkout_quantity('[]'::jsonb) $$, '22023', 'invalid_checkout_quantity', 'rejects arrays');
SELECT throws_ok($$ SELECT public.parse_checkout_quantity('{}'::jsonb) $$, '22023', 'invalid_checkout_quantity', 'rejects objects');

SELECT * FROM finish();
ROLLBACK;
