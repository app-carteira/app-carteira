-- Carteira: banco no Supabase.
-- Fica no mesmo projeto do App da Fazenda, em tabelas próprias (fin_*). Não altera nada do que já existe.
-- Pode rodar de novo sem perder dados.
-- O app só acessa os dados pelas funções fin_enviar() e fin_mudancas(); as tabelas não têm acesso direto.

create table if not exists public.fin_registros (
  user_id uuid not null references auth.users(id) on delete cascade,
  col text not null,
  id text not null,
  dados jsonb not null,
  seq bigint not null,
  atualizado timestamptz not null default now(),
  primary key (user_id, col, id)
);
create unique index if not exists fin_registros_seq on public.fin_registros (user_id, seq);

-- ordem das mudanças, dada pelo servidor (o relógio dos aparelhos não conta)
create table if not exists public.fin_contador (
  user_id uuid primary key references auth.users(id) on delete cascade,
  seq bigint not null default 0
);
-- envios já aplicados: repetir um envio não duplica nem desfaz nada
create table if not exists public.fin_envios (
  user_id uuid not null references auth.users(id) on delete cascade,
  op uuid not null,
  seq bigint not null,
  em timestamptz not null default now(),
  primary key (user_id, op)
);

alter table public.fin_registros enable row level security;
alter table public.fin_contador enable row level security;
alter table public.fin_envios enable row level security;
revoke all on public.fin_registros, public.fin_contador, public.fin_envios from public, anon, authenticated;

-- usa privado.usuario(), já criada pelo App da Fazenda: confere o login e os dois fatores

create or replace function public.fin_enviar(ops jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := privado.usuario();
  n bigint; x jsonb; r jsonb := '[]'; ant public.fin_registros; feito bigint; conf boolean;
  v_op uuid; v_col text; v_id text; v_dados jsonb;
begin
  if jsonb_typeof(ops) <> 'array' or jsonb_array_length(ops) > 100 then
    raise exception 'ENVIO_INVALIDO' using errcode = '22023';
  end if;
  insert into public.fin_contador (user_id) values (u) on conflict do nothing;
  -- a trava faz um aparelho esperar o outro: a ordem de seq é a ordem de gravação
  select c.seq into n from public.fin_contador c where c.user_id = u for update;
  for x in select value from jsonb_array_elements(ops) loop
    begin
      v_op := (x ->> 'op')::uuid; v_col := x ->> 'col'; v_id := x ->> 'id'; v_dados := x -> 'dados';
      if v_op is null or v_col is null or v_id is null
         or v_col <> all (array['config','contas','categorias','lancamentos','agendados','orcamentos','auditoria'])
         or v_id !~ '^[A-Za-z0-9_.~:@+-]{1,200}$'
         or jsonb_typeof(v_dados) is distinct from 'object'
         or octet_length(v_dados::text) > 262144 then
        raise exception 'REGISTRO_INVALIDO';
      end if;
      select e.seq into feito from public.fin_envios e where e.user_id = u and e.op = v_op;
      if found then
        r := r || jsonb_build_object('op', v_op, 'ok', true, 'seq', feito, 'conflito', false);
        continue;
      end if;
      select g.* into ant from public.fin_registros g where g.user_id = u and g.col = v_col and g.id = v_id;
      conf := found and ant.seq > coalesce((x ->> 'base')::bigint, 0) and ant.dados is distinct from v_dados;
      if conf then
        n := n + 1;
        insert into public.fin_registros (user_id, col, id, dados, seq) values (u, 'auditoria', 'cf' || replace(gen_random_uuid()::text, '-', ''),
          jsonb_build_object('quando', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'col', v_col, 'reg', v_id, 'acao', 'substituído pela edição do outro aparelho', 'antes', ant.dados), n);
      end if;
      n := n + 1;
      insert into public.fin_registros as g (user_id, col, id, dados, seq) values (u, v_col, v_id, v_dados, n)
        on conflict (user_id, col, id) do update set dados = excluded.dados, seq = excluded.seq, atualizado = now();
      insert into public.fin_envios (user_id, op, seq) values (u, v_op, n);
      r := r || jsonb_build_object('op', v_op, 'ok', true, 'seq', n, 'conflito', conf);
    exception when others then
      r := r || jsonb_build_object('op', x ->> 'op', 'ok', false, 'erro', sqlerrm);
    end;
  end loop;
  update public.fin_contador c set seq = n where c.user_id = u;
  return r;
end $$;

create or replace function public.fin_mudancas(desde bigint, limite int default 500) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := privado.usuario(); r jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('col', t.col, 'id', t.id, 'dados', t.dados, 'seq', t.seq) order by t.seq), '[]') into r
  from (select g.* from public.fin_registros g where g.user_id = u and g.seq > desde order by g.seq limit least(greatest(limite, 1), 1000)) t;
  return r;
end $$;

revoke all on function public.fin_enviar(jsonb) from public, anon;
revoke all on function public.fin_mudancas(bigint, int) from public, anon;
grant execute on function public.fin_enviar(jsonb) to authenticated;
grant execute on function public.fin_mudancas(bigint, int) to authenticated;
