-- Arte (imagem/logotipo) do evento da agenda. Só acrescenta uma coluna; eventos existentes ficam sem arte.
alter table public.church_events add column if not exists image_url text check (image_url is null or length(image_url) <= 600);
