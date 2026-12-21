CREATE TABLE app.members (
  id UUID PRIMARY KEY,
  auth_user_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 40)
);
CREATE TABLE app.songs (
  id UUID PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 100),
  normalized_title TEXT NOT NULL UNIQUE
);
CREATE TABLE app.rehearsals (
  id UUID PRIMARY KEY,
  rehearsal_date DATE NOT NULL,
  created_by UUID NOT NULL REFERENCES app.members(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX rehearsals_date_idx ON app.rehearsals(rehearsal_date);
CREATE TABLE app.rehearsal_songs (
  rehearsal_id UUID NOT NULL REFERENCES app.rehearsals(id),
  song_id UUID NOT NULL REFERENCES app.songs(id),
  position INTEGER NOT NULL CHECK (position >= 0),
  PRIMARY KEY (rehearsal_id, song_id)
);
CREATE TABLE app.attendance (
  rehearsal_id UUID NOT NULL REFERENCES app.rehearsals(id),
  member_id UUID NOT NULL REFERENCES app.members(id),
  status TEXT NOT NULL CHECK (status IN ('present', 'leave')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (rehearsal_id, member_id)
);
CREATE TABLE app.practices (
  id UUID PRIMARY KEY,
  practice_date DATE NOT NULL,
  member_id UUID NOT NULL REFERENCES app.members(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX practices_member_date_idx ON app.practices(member_id, practice_date);
CREATE TABLE app.practice_songs (
  practice_id UUID NOT NULL REFERENCES app.practices(id),
  song_id UUID NOT NULL REFERENCES app.songs(id),
  position INTEGER NOT NULL CHECK (position >= 0),
  PRIMARY KEY (practice_id, song_id)
);
