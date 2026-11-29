DELETE FROM "campus_problems"
WHERE "title_en" IN (
  'Transportation',
  'Classroom availability',
  'Internet access',
  'Study spaces & library',
  'University restaurant'
);

UPDATE "campus_problems" SET "sort_order" = "id" - 5;
