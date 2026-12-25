-- Refresh public January copy without changing any schedules, artwork, or activity records.
BEGIN;
UPDATE public.tbb_homepage_content
SET theme_month = 'January 2027',
    theme_title = 'Once Upon a New Year',
    theme_description = 'A fairytale beginning to a brand new year! Inspired by enchanted kingdoms, timeless storybooks and royal elegance, January embraces the magic of fresh starts, personal growth and writing our own stories!'
WHERE id = 1;
UPDATE public.tbb_monthly_activity_themes
SET title = 'Once Upon a New Year',
    description = 'A fairytale beginning to a brand new year! Inspired by enchanted kingdoms, timeless storybooks and royal elegance, January embraces the magic of fresh starts, personal growth and writing our own stories!',
    updated_at = now()
WHERE theme_month = DATE '2027-01-01';
COMMIT;
