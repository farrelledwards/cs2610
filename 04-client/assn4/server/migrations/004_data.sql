-- Dummy data for testing.
-- Every seeded user's password is: password123
-- IDs are looked up by username / poll title / option text rather than hardcoded,
-- so this works even if you've already registered other users.

-- Users ---------------------------------------------------------------------
INSERT INTO users (username, email, password_hash) VALUES
  ('alice',   'alice@example.com',   '$2b$10$yD.2B8nQYhztjYsEHEbCTOUXdPakSTJ3RKTkq7g114D1tfe7gBkDu'),
  ('bob',     'bob@example.com',     '$2b$10$yD.2B8nQYhztjYsEHEbCTOUXdPakSTJ3RKTkq7g114D1tfe7gBkDu'),
  ('charlie', 'charlie@example.com', '$2b$10$yD.2B8nQYhztjYsEHEbCTOUXdPakSTJ3RKTkq7g114D1tfe7gBkDu'),
  ('dana',    'dana@example.com',    '$2b$10$yD.2B8nQYhztjYsEHEbCTOUXdPakSTJ3RKTkq7g114D1tfe7gBkDu'),
  ('eve',     'eve@example.com',     '$2b$10$yD.2B8nQYhztjYsEHEbCTOUXdPakSTJ3RKTkq7g114D1tfe7gBkDu')
ON CONFLICT DO NOTHING;

-- Polls ---------------------------------------------------------------------
INSERT INTO polls (title, description, allow_anonymous, user_id, created_at)
SELECT p.title, p.description, p.allow_anonymous, u.id, p.created_at
FROM (VALUES
  ('Best programming language?',  'Settle this once and for all.',                 FALSE, 'alice',   NOW() - INTERVAL '10 days'),
  ('Lunch spot for Friday',       'Team lunch — pick where we go.',                TRUE,  'alice',   NOW() - INTERVAL '3 days'),
  ('Tabs or spaces?',             NULL,                                            TRUE,  'bob',     NOW() - INTERVAL '7 days'),
  ('Favorite season',             'Which time of year do you like best?',          FALSE, 'charlie', NOW() - INTERVAL '5 days'),
  ('Next club meeting day',       'Choose the day that works best for everyone.',  FALSE, 'dana',    NOW() - INTERVAL '1 day'),
  ('Brand new poll (no votes)',   'Useful for testing the empty-results state.',   TRUE,  'eve',     NOW())
) AS p(title, description, allow_anonymous, username, created_at)
JOIN users u ON u.username = p.username;

-- Options -------------------------------------------------------------------
INSERT INTO options (poll_id, text)
SELECT po.id, o.text
FROM (VALUES
  ('Best programming language?', 'JavaScript'),
  ('Best programming language?', 'Python'),
  ('Best programming language?', 'Rust'),
  ('Best programming language?', 'Go'),
  ('Lunch spot for Friday',      'Tacos'),
  ('Lunch spot for Friday',      'Pizza'),
  ('Lunch spot for Friday',      'Sushi'),
  ('Tabs or spaces?',            'Tabs'),
  ('Tabs or spaces?',            'Spaces'),
  ('Favorite season',            'Spring'),
  ('Favorite season',            'Summer'),
  ('Favorite season',            'Fall'),
  ('Favorite season',            'Winter'),
  ('Next club meeting day',      'Monday'),
  ('Next club meeting day',      'Wednesday'),
  ('Next club meeting day',      'Thursday'),
  ('Brand new poll (no votes)',  'Yes'),
  ('Brand new poll (no votes)',  'No'),
  ('Brand new poll (no votes)',  'Maybe')
) AS o(poll_title, text)
JOIN polls po ON po.title = o.poll_title;

-- Votes (one per user per poll) ---------------------------------------------
INSERT INTO votes (option_id, poll_id, user_id)
SELECT op.id, po.id, u.id
FROM (VALUES
  ('alice',   'Best programming language?', 'Rust'),
  ('bob',     'Best programming language?', 'Python'),
  ('charlie', 'Best programming language?', 'Python'),
  ('dana',    'Best programming language?', 'JavaScript'),
  ('eve',     'Best programming language?', 'Python'),

  ('alice',   'Lunch spot for Friday',      'Tacos'),
  ('bob',     'Lunch spot for Friday',      'Tacos'),
  ('charlie', 'Lunch spot for Friday',      'Sushi'),

  ('alice',   'Tabs or spaces?',            'Spaces'),
  ('bob',     'Tabs or spaces?',            'Tabs'),
  ('dana',    'Tabs or spaces?',            'Spaces'),
  ('eve',     'Tabs or spaces?',            'Tabs'),

  ('alice',   'Favorite season',            'Fall'),
  ('charlie', 'Favorite season',            'Winter'),
  ('dana',    'Favorite season',            'Fall'),
  ('eve',     'Favorite season',            'Summer'),

  ('bob',     'Next club meeting day',      'Wednesday')
) AS v(username, poll_title, option_text)
JOIN users   u  ON u.username = v.username
JOIN polls   po ON po.title   = v.poll_title
JOIN options op ON op.poll_id = po.id AND op.text = v.option_text;
