-- Grundstock an Meilensteinen (#123). Ohne ihn startet ein neuer Server ohne
-- Meilensteine: Die Seite bleibt leer und abgeschlossene Workouts lösen nie
-- einen aus. Nur Regeln ohne Übungsbezug, denn die IDs der Übungen sind auf
-- jedem Server andere. Admins ändern, ergänzen oder deaktivieren sie im
-- Admin-Bereich. Bestehende Schlüssel bleiben unverändert.
INSERT INTO milestone_definition (key, name, description, rule) VALUES
  ('erstes-workout', 'Erstes Workout', 'Dein erstes Workout ist geschafft.', '{"metric":"workout_count","threshold":1}'),
  ('workouts-10', '10 Workouts', 'Zehn Einheiten, das Training wird zur Gewohnheit.', '{"metric":"workout_count","threshold":10}'),
  ('workouts-25', '25 Workouts', 'Fünfundzwanzig Einheiten im Logbuch.', '{"metric":"workout_count","threshold":25}'),
  ('workouts-50', '50 Workouts', 'Fünfzig Einheiten, starke Konstanz.', '{"metric":"workout_count","threshold":50}'),
  ('workouts-100', '100 Workouts', 'Hundert Einheiten.', '{"metric":"workout_count","threshold":100}'),
  ('workouts-250', '250 Workouts', 'Zweihundertfünfzig Einheiten.', '{"metric":"workout_count","threshold":250}'),
  ('serie-4-wochen', '4 Wochen in Folge', 'Vier Wochen hintereinander mindestens ein Workout pro Woche.', '{"metric":"streak_weeks","threshold":4}'),
  ('serie-12-wochen', '12 Wochen in Folge', 'Ein Vierteljahr ohne Trainingspause.', '{"metric":"streak_weeks","threshold":12}'),
  ('serie-26-wochen', 'Ein halbes Jahr in Folge', 'Sechsundzwanzig Wochen hintereinander trainiert.', '{"metric":"streak_weeks","threshold":26}'),
  ('serie-52-wochen', 'Ein Jahr in Folge', 'Jede Woche eines ganzen Jahres trainiert.', '{"metric":"streak_weeks","threshold":52}'),
  ('volumen-10-t', '10 Tonnen bewegt', 'Zusammen 10.000 kg in allen Workouts.', '{"metric":"total_volume_kg","threshold":10000}'),
  ('volumen-100-t', '100 Tonnen bewegt', 'Zusammen 100.000 kg in allen Workouts.', '{"metric":"total_volume_kg","threshold":100000}'),
  ('volumen-1000-t', '1.000 Tonnen bewegt', 'Zusammen eine Million Kilogramm.', '{"metric":"total_volume_kg","threshold":1000000}')
ON CONFLICT (key) DO NOTHING;
