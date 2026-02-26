create table public.option_contracts (
  id uuid not null default gen_random_uuid (),
  underlying_symbol_id uuid not null,
  strike_price numeric not null,
  option_type character varying(10) not null,
  expiry_date date not null,
  security_id character varying(50) null,
  exchange_token character varying(50) null,
  lot_size integer null,
  is_active boolean null default true,
  created_at timestamp with time zone null default now(),
  last_refreshed_at timestamp with time zone null,
  constraint option_contracts_pkey primary key (id),
  constraint option_contracts_underlying_symbol_id_fkey foreign KEY (underlying_symbol_id) references symbols (id) on delete CASCADE,
  constraint option_contracts_option_type_check check (
    (
      (option_type)::text = any (
        (
          array['CE'::character varying, 'PE'::character varying]
        )::text[]
      )
    )
  )
) TABLESPACE pg_default;

create index IF not exists idx_option_lookup on public.option_contracts using btree (
  underlying_symbol_id,
  expiry_date,
  strike_price,
  option_type
) TABLESPACE pg_default;
