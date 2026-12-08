-- Comisionamiento: etapas → tablas dinámicas → columnas configurables → registros (jsonb).

create table if not exists public.commissioning_stages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  summary text not null default '',
  icon_key text not null default 'checklist' check (icon_key in ('checklist', 'tools', 'shield', 'gauge')),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.commissioning_tables (
  id uuid primary key default gen_random_uuid(),
  stage_id uuid not null references public.commissioning_stages (id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists commissioning_tables_stage_idx on public.commissioning_tables (stage_id);

create table if not exists public.commissioning_column_defs (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.commissioning_tables (id) on delete cascade,
  column_key text not null,
  label text not null,
  field_type text not null default 'text' check (field_type in ('text', 'textarea', 'number', 'date', 'select')),
  options jsonb not null default '[]'::jsonb,
  sort_order int not null default 0,
  required boolean not null default false,
  created_at timestamptz not null default now(),
  unique (table_id, column_key)
);

create index if not exists commissioning_column_defs_table_idx on public.commissioning_column_defs (table_id);

create table if not exists public.commissioning_rows (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.commissioning_tables (id) on delete cascade,
  cells jsonb not null default '{}'::jsonb,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists commissioning_rows_table_idx on public.commissioning_rows (table_id);

alter table public.commissioning_stages enable row level security;
alter table public.commissioning_tables enable row level security;
alter table public.commissioning_column_defs enable row level security;
alter table public.commissioning_rows enable row level security;

grant select, insert, update, delete on table public.commissioning_stages to postgres, anon, authenticated, service_role;
grant select, insert, update, delete on table public.commissioning_tables to postgres, anon, authenticated, service_role;
grant select, insert, update, delete on table public.commissioning_column_defs to postgres, anon, authenticated, service_role;
grant select, insert, update, delete on table public.commissioning_rows to postgres, anon, authenticated, service_role;

drop policy if exists commissioning_stages_service_all on public.commissioning_stages;
create policy commissioning_stages_service_all on public.commissioning_stages for all to service_role using (true) with check (true);

drop policy if exists commissioning_tables_service_all on public.commissioning_tables;
create policy commissioning_tables_service_all on public.commissioning_tables for all to service_role using (true) with check (true);

drop policy if exists commissioning_column_defs_service_all on public.commissioning_column_defs;
create policy commissioning_column_defs_service_all on public.commissioning_column_defs for all to service_role using (true) with check (true);

drop policy if exists commissioning_rows_service_all on public.commissioning_rows;
create policy commissioning_rows_service_all on public.commissioning_rows for all to service_role using (true) with check (true);

drop policy if exists commissioning_stages_anon_all on public.commissioning_stages;
create policy commissioning_stages_anon_all on public.commissioning_stages for all to anon, authenticated using (true) with check (true);

drop policy if exists commissioning_tables_anon_all on public.commissioning_tables;
create policy commissioning_tables_anon_all on public.commissioning_tables for all to anon, authenticated using (true) with check (true);

drop policy if exists commissioning_column_defs_anon_all on public.commissioning_column_defs;
create policy commissioning_column_defs_anon_all on public.commissioning_column_defs for all to anon, authenticated using (true) with check (true);

drop policy if exists commissioning_rows_anon_all on public.commissioning_rows;
create policy commissioning_rows_anon_all on public.commissioning_rows for all to anon, authenticated using (true) with check (true);

-- Etapas por defecto
insert into public.commissioning_stages (id, name, summary, icon_key, sort_order)
values
  (
    'a0000001-0001-4000-8000-000000000001',
    'Mechanical Completion',
    'Cierre mecánico de paquetes y liberación de punch list.',
    'checklist',
    1
  ),
  (
    'a0000001-0001-4000-8000-000000000002',
    'Precomisionamiento',
    'Actividades de flushing, loop check, calibración y pruebas previas al arranque.',
    'tools',
    2
  )
on conflict (id) do nothing;

insert into public.commissioning_tables (id, stage_id, name, sort_order)
values
  ('b0000001-0001-4000-8000-000000000001', 'a0000001-0001-4000-8000-000000000001', 'Lista de verificación MC', 1),
  ('b0000001-0001-4000-8000-000000000002', 'a0000001-0001-4000-8000-000000000002', 'Actividades de precomisionamiento', 1)
on conflict (id) do nothing;

-- Columnas estándar (misma plantilla en ambas tablas)
insert into public.commissioning_column_defs (table_id, column_key, label, field_type, options, sort_order, required)
select t.id, col.column_key, col.label, col.field_type, col.options::jsonb, col.sort_order, col.required
from public.commissioning_tables t
cross join (
  values
    ('actividad', 'Actividad', 'text', '[]', 1, true),
    ('actividad_ref', 'Referencia', 'text', '[]', 2, false),
    ('tipo', 'Tipo', 'text', '[]', 3, true),
    ('sistema', 'Sistema', 'text', '[]', 4, true),
    ('equipo', 'Equipo', 'text', '[]', 5, true),
    ('responsable', 'Responsable', 'text', '[]', 6, false),
    ('fecha', 'Fecha', 'date', '[]', 7, false),
    ('estado', 'Estado', 'select', '["pendiente","en_proceso","finalizado"]', 8, true),
    ('avance', 'Avance %', 'number', '[]', 9, false)
) as col(column_key, label, field_type, options, sort_order, required)
where t.id in (
  'b0000001-0001-4000-8000-000000000001',
  'b0000001-0001-4000-8000-000000000002'
)
on conflict (table_id, column_key) do nothing;

-- Mechanical Completion — 8 ítems, 2 finalizados
insert into public.commissioning_rows (table_id, sort_order, cells)
select v.table_id::uuid, v.sort_order::int, v.cells::jsonb
from (values
  ('b0000001-0001-4000-8000-000000000001', 1, '{"actividad":"Inspección de soportes y anclajes","actividad_ref":"MC-PKG-01","tipo":"Inspección","sistema":"Estructuras","equipo":"Paquete A","responsable":"Ing. Ana Ruiz","fecha":"2026-02-10","estado":"finalizado","avance":"100"}'),
  ('b0000001-0001-4000-8000-000000000001', 2, '{"actividad":"Torqueado de bridas críticas","actividad_ref":"MC-PKG-02","tipo":"Mecánico","sistema":"Gas","equipo":"Líneas HP","responsable":"Ing. Carlos Mendoza","fecha":"2026-02-12","estado":"finalizado","avance":"100"}'),
  ('b0000001-0001-4000-8000-000000000001', 3, '{"actividad":"Limpieza de líneas antes MC","actividad_ref":"MC-PKG-03","tipo":"Limpieza","sistema":"Agua","equipo":"WS-100","responsable":"Ing. Pedro Nava","fecha":"2026-02-18","estado":"en_proceso","avance":"55"}'),
  ('b0000001-0001-4000-8000-000000000001', 4, '{"actividad":"Verificación de punch list eléctrico","actividad_ref":"MC-PKG-04","tipo":"Eléctrico","sistema":"Electricidad","equipo":"MCC-1","responsable":"Ing. Laura Kim","fecha":"2026-02-20","estado":"pendiente","avance":"0"}'),
  ('b0000001-0001-4000-8000-000000000001', 5, '{"actividad":"Prueba hidrostática skid agua","actividad_ref":"MC-PKG-05","tipo":"Prueba","sistema":"Agua","equipo":"P-101A","responsable":"Ing. Carlos Mendoza","fecha":"2026-02-22","estado":"en_proceso","avance":"40"}'),
  ('b0000001-0001-4000-8000-000000000001', 6, '{"actividad":"Rotación libre de agitadores","actividad_ref":"MC-PKG-06","tipo":"Mecánico","sistema":"Proceso","equipo":"AG-210","responsable":"Ing. Pedro Nava","fecha":"2026-02-24","estado":"pendiente","avance":"0"}'),
  ('b0000001-0001-4000-8000-000000000001', 7, '{"actividad":"Etiquetado de líneas y válvulas","actividad_ref":"MC-PKG-07","tipo":"Documentación","sistema":"General","equipo":"Campo","responsable":"Ing. Ana Ruiz","fecha":"2026-02-26","estado":"en_proceso","avance":"70"}'),
  ('b0000001-0001-4000-8000-000000000001', 8, '{"actividad":"Cierre de punch list instrumentación","actividad_ref":"MC-PKG-08","tipo":"Instrumentación","sistema":"Instrumentación","equipo":"FT-101","responsable":"Ing. Laura Kim","fecha":"2026-02-28","estado":"pendiente","avance":"0"}')
) as v(table_id, sort_order, cells)
where not exists (
  select 1 from public.commissioning_rows r where r.table_id = 'b0000001-0001-4000-8000-000000000001'
);

-- Precomisionamiento — 17 actividades (7 finalizadas)
insert into public.commissioning_rows (table_id, sort_order, cells)
select v.table_id::uuid, v.sort_order::int, v.cells::jsonb
from (values
  ('b0000001-0001-4000-8000-000000000002', 1, '{"actividad":"Flushing — Línea de Agua","actividad_ref":"WS-100-L01","tipo":"Flushing","sistema":"Agua","equipo":"Línea L01","responsable":"Ing. Carlos Mendoza","fecha":"2026-02-28","estado":"finalizado","avance":"100"}'),
  ('b0000001-0001-4000-8000-000000000002', 2, '{"actividad":"Loop Check — Cierre de lazo FV-401","actividad_ref":"LC-401","tipo":"Loop Check","sistema":"Instrumentación","equipo":"FV-401","responsable":"Ing. Pedro Nava","fecha":"2026-03-02","estado":"en_proceso","avance":"65"}'),
  ('b0000001-0001-4000-8000-000000000002', 3, '{"actividad":"Input / Output Check — Rack DCS","actividad_ref":"IO-DCS-A","tipo":"Input / Output Check","sistema":"Control","equipo":"DCS-A","responsable":"Ing. Laura Kim","fecha":"2026-03-03","estado":"en_proceso","avance":"50"}'),
  ('b0000001-0001-4000-8000-000000000002', 4, '{"actividad":"Calibración PT-401 / TT-401","actividad_ref":"CAL-401","tipo":"Calibración","sistema":"Instrumentación","equipo":"PT-401 / TT-401","responsable":"Ing. Ana Ruiz","fecha":"2026-03-05","estado":"pendiente","avance":"0"}'),
  ('b0000001-0001-4000-8000-000000000002', 5, '{"actividad":"Prueba de Fugas — Compresor C-201","actividad_ref":"LEAK-C201","tipo":"Prueba de Fugas","sistema":"Gas","equipo":"C-201 / Líneas","responsable":"Ing. Carlos Mendoza","fecha":"2026-02-27","estado":"finalizado","avance":"100"}'),
  ('b0000001-0001-4000-8000-000000000002', 6, '{"actividad":"Fail Open — FV-502","actividad_ref":"FO-502","tipo":"Fail Open","sistema":"Instrumentación","equipo":"FV-502","responsable":"Ing. Pedro Nava","fecha":"2026-03-08","estado":"pendiente","avance":"0"}'),
  ('b0000001-0001-4000-8000-000000000002', 7, '{"actividad":"Fail Close — FV-401","actividad_ref":"FC-401","tipo":"Fail Close","sistema":"Instrumentación","equipo":"FV-401","responsable":"Ing. Ana Ruiz","fecha":"2026-02-26","estado":"finalizado","avance":"100"}'),
  ('b0000001-0001-4000-8000-000000000002', 8, '{"actividad":"Interlocks — ESD-001","actividad_ref":"IL-ESD001","tipo":"Interlocks","sistema":"Seguridad","equipo":"ESD-001","responsable":"Ing. Laura Kim","fecha":"2026-03-01","estado":"en_proceso","avance":"45"}'),
  ('b0000001-0001-4000-8000-000000000002', 9, '{"actividad":"Limpieza química — TK-301","actividad_ref":"CLN-TK301","tipo":"Cleaning","sistema":"Agua","equipo":"TK-301","responsable":"Ing. Carlos Mendoza","fecha":"2026-03-04","estado":"finalizado","avance":"100"}'),
  ('b0000001-0001-4000-8000-000000000002', 10, '{"actividad":"Secuencia sin presión — arranque frío","actividad_ref":"SEQ-COLD","tipo":"Secuencia sin presión","sistema":"Control","equipo":"DCS-A","responsable":"Ing. Pedro Nava","fecha":"2026-03-09","estado":"pendiente","avance":"0"}'),
  ('b0000001-0001-4000-8000-000000000002', 11, '{"actividad":"Barrido de líneas de gas","actividad_ref":"SW-GAS-01","tipo":"Barrido de líneas","sistema":"Gas","equipo":"Header principal","responsable":"Ing. Ana Ruiz","fecha":"2026-03-06","estado":"en_proceso","avance":"30"}'),
  ('b0000001-0001-4000-8000-000000000002', 12, '{"actividad":"Limpieza de tanques de almacenamiento","actividad_ref":"CLN-TANKS","tipo":"Limpieza de tanques","sistema":"Agua","equipo":"TK-301","responsable":"Ing. Carlos Mendoza","fecha":"2026-03-07","estado":"finalizado","avance":"100"}'),
  ('b0000001-0001-4000-8000-000000000002', 13, '{"actividad":"Verificación instrumental de campo","actividad_ref":"VI-FIELD","tipo":"Verificación Instrumental","sistema":"Instrumentación","equipo":"Campo","responsable":"Ing. Laura Kim","fecha":"2026-03-10","estado":"en_proceso","avance":"20"}'),
  ('b0000001-0001-4000-8000-000000000002', 14, '{"actividad":"Instalación SIS / Seguridad funcional","actividad_ref":"SIS-001","tipo":"Instalación SIS / Seguridad","sistema":"Seguridad","equipo":"SIS rack","responsable":"Ing. Pedro Nava","fecha":"2026-03-11","estado":"pendiente","avance":"0"}'),
  ('b0000001-0001-4000-8000-000000000002', 15, '{"actividad":"Adecuación de instrumentación — lazo FT-101","actividad_ref":"INST-FT101","tipo":"Adecuación de instrumentación","sistema":"Instrumentación","equipo":"FT-101","responsable":"Ing. Ana Ruiz","fecha":"2026-03-12","estado":"finalizado","avance":"100"}'),
  ('b0000001-0001-4000-8000-000000000002', 16, '{"actividad":"Flushing — circuito de retorno","actividad_ref":"FL-RET","tipo":"Flushing","sistema":"Agua","equipo":"Línea L02","responsable":"Ing. Carlos Mendoza","fecha":"2026-03-13","estado":"en_proceso","avance":"75"}'),
  ('b0000001-0001-4000-8000-000000000002', 17, '{"actividad":"Flushing — línea de servicio","actividad_ref":"FL-SVC","tipo":"Flushing","sistema":"Agua","equipo":"Línea L03","responsable":"Ing. Pedro Nava","fecha":"2026-03-14","estado":"pendiente","avance":"0"}')
) as v(table_id, sort_order, cells)
where not exists (
  select 1 from public.commissioning_rows r where r.table_id = 'b0000001-0001-4000-8000-000000000002'
);

notify pgrst, 'reload schema';