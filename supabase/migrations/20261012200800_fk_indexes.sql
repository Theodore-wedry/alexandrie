-- Alexandrie — index des clés étrangères (suppressions en cascade et jointures rapides).
create index if not exists messages_conversation_user on public.messages (conversation_id, user_id);
create index if not exists events_actor on public.events (actor_id);
create index if not exists profiles_status_changed_by on public.profiles (status_changed_by);
create index if not exists app_settings_updated_by on public.app_settings (updated_by);
