-- Inventario de equipos: campos fijos + JSON para atributos dinámicos definidos por el admin.

create table if not exists public.equipment_field_defs (
  id uuid primary key default gen_random_uuid(),
  field_key text not null unique,
  label text not null,
  field_type text not null default 'text' check (field_type in ('text', 'number', 'textarea')),
  placeholder text not null default '',
  sort_order int not null default 0,
  required boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.equipment_systems (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort_order int not null default 0
);

create table if not exists public.equipment_items (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  subtitle text not null default '',
  category text not null default '',
  manufacturer text not null default '',
  model text not null default '',
  serial_number text not null default '',
  system_name text not null default '',
  status text not null default 'activo' check (status in ('activo', 'en_proceso', 'inactivo')),
  extra jsonb not null default '{}'::jsonb,
  photo_urls text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists equipment_items_system_idx on public.equipment_items (system_name);
create index if not exists equipment_items_category_idx on public.equipment_items (category);

alter table public.equipment_field_defs enable row level security;
alter table public.equipment_systems enable row level security;
alter table public.equipment_items enable row level security;

grant select, insert, update, delete on table public.equipment_field_defs to postgres, anon, authenticated, service_role;
grant select, insert, update, delete on table public.equipment_systems to postgres, anon, authenticated, service_role;
grant select, insert, update, delete on table public.equipment_items to postgres, anon, authenticated, service_role;

drop policy if exists equipment_field_defs_service_all on public.equipment_field_defs;
create policy equipment_field_defs_service_all on public.equipment_field_defs for all to service_role using (true) with check (true);

drop policy if exists equipment_systems_service_all on public.equipment_systems;
create policy equipment_systems_service_all on public.equipment_systems for all to service_role using (true) with check (true);

drop policy if exists equipment_items_service_all on public.equipment_items;
create policy equipment_items_service_all on public.equipment_items for all to service_role using (true) with check (true);

drop policy if exists equipment_field_defs_anon_all on public.equipment_field_defs;
create policy equipment_field_defs_anon_all on public.equipment_field_defs for all to anon, authenticated using (true) with check (true);

drop policy if exists equipment_systems_anon_all on public.equipment_systems;
create policy equipment_systems_anon_all on public.equipment_systems for all to anon, authenticated using (true) with check (true);

drop policy if exists equipment_items_anon_all on public.equipment_items;
create policy equipment_items_anon_all on public.equipment_items for all to anon, authenticated using (true) with check (true);

insert into public.equipment_systems (name, sort_order)
values
  ('Agua', 1),
  ('Gas', 2),
  ('Electricidad', 3),
  ('Vapor', 4),
  ('Aire', 5)
on conflict (name) do nothing;

insert into public.equipment_items (code, name, subtitle, category, manufacturer, system_name, status)
values
  ('P-101A', 'Bomba Centrífuga Principal', 'OHP-250', 'Bombas', 'Sulzer', 'Agua', 'activo'),
  ('C-201', 'Compresor de Tornillo', '', 'Compresores', 'Ariel', 'Gas', 'activo'),
  ('TK-301', 'Tanque de Almacenamiento TK-301', '', 'Tanques', 'CB&I', 'Agua', 'activo'),
  ('M-401', 'Motor Principal', '185 kW', 'Motores', 'ABB', 'Electricidad', 'activo'),
  ('V-501', 'Válvula de Control Automática', '', 'Válvulas', 'Fisher', 'Gas', 'activo'),
  ('FAN-601', 'Ventilador de Tiraje Inducido', '', 'Ventiladores', 'Howden', 'Aire', 'en_proceso'),
  ('E-901', 'Intercambiador de Calor', '', 'Intercambiadores', 'Alfa Laval', 'Vapor', 'activo')
on conflict (code) do nothing;

notify pgrst, 'reload schema';