-- Live study groups are independent of attendance and single-stream chat.
-- Only the authenticated FastAPI service reads the private chat tables.
CREATE TABLE IF NOT EXISTS live_groups (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 creator uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 class_id uuid REFERENCES live_classes(id) ON DELETE CASCADE,
 title text NOT NULL CHECK (length(title) BETWEEN 1 AND 70),
 about text NOT NULL DEFAULT '' CHECK (length(about)<=400),
 code uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 expires timestamptz,
 approval boolean NOT NULL DEFAULT true,
 broadcast boolean NOT NULL DEFAULT false,
 media boolean NOT NULL DEFAULT true,
 slow integer NOT NULL DEFAULT 0 CHECK (slow IN (0,10,30,60,300)),
 topics text[] NOT NULL DEFAULT '{}',
 revision bigint NOT NULL DEFAULT 1,
 updated timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS live_groups_creator ON live_groups(creator);
CREATE INDEX IF NOT EXISTS live_groups_class ON live_groups(class_id) WHERE class_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS live_group_members (
 gid uuid NOT NULL REFERENCES live_groups(id) ON DELETE CASCADE,
 uid uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 role text NOT NULL CHECK (role IN ('owner','admin','member','pending','banned')),
 muted boolean NOT NULL DEFAULT false,
 restricted boolean NOT NULL DEFAULT false,
 seen bigint NOT NULL DEFAULT 0,
 sent_at timestamptz,
 typing_until timestamptz,
 PRIMARY KEY(gid,uid)
);
CREATE INDEX IF NOT EXISTS live_group_user ON live_group_members(uid,gid);

CREATE TABLE IF NOT EXISTS live_group_messages (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 gid uuid NOT NULL REFERENCES live_groups(id) ON DELETE CASCADE,
 uid uuid REFERENCES users(id) ON DELETE SET NULL,
 client_id uuid NOT NULL,
 sent timestamptz NOT NULL DEFAULT clock_timestamp(),
 edited timestamptz,
 topic text NOT NULL DEFAULT '',
 body text NOT NULL CHECK (length(body)<=3000),
 reply bigint REFERENCES live_group_messages(id) ON DELETE SET NULL,
 pinned boolean NOT NULL DEFAULT false,
 options text[],
 answer smallint,
 closed boolean NOT NULL DEFAULT false,
 filename text,
 mime text,
 size integer NOT NULL DEFAULT 0 CHECK(size BETWEEN 0 AND 1572864),
 content bytea,
 UNIQUE(gid,uid,client_id)
);
CREATE INDEX IF NOT EXISTS live_group_page ON live_group_messages(gid,id DESC);
CREATE INDEX IF NOT EXISTS live_group_upload ON live_group_messages(uid) WHERE size>0;
CREATE INDEX IF NOT EXISTS live_group_pins ON live_group_messages(gid,id DESC) WHERE pinned;
CREATE INDEX IF NOT EXISTS live_group_reply ON live_group_messages(reply) WHERE reply IS NOT NULL;
CREATE TABLE IF NOT EXISTS live_group_actions (
 mid bigint NOT NULL REFERENCES live_group_messages(id) ON DELETE CASCADE,
 uid uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reaction text,
 vote smallint,
 saved boolean NOT NULL DEFAULT false,
 PRIMARY KEY(mid,uid)
);
CREATE INDEX IF NOT EXISTS live_group_actions_user ON live_group_actions(uid,mid);

DO $chat$
DECLARE t text; r text;
BEGIN
 FOREACH t IN ARRAY ARRAY['live_groups','live_group_members','live_group_messages','live_group_actions'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC',t);
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') LOOP
   EXECUTE format('REVOKE ALL ON public.%I FROM %I',t,r);
  END LOOP;
 END LOOP;
END
$chat$;
