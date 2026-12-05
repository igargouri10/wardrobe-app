-- Catches unit mix-ups (inches typed as cm and the other way round).
select *
from {{ ref('stg_size_chart') }}
where (measure = 'chest'  and (min_cm < 60 or max_cm > 180))
   or (measure = 'waist'  and (min_cm < 50 or max_cm > 180))
   or (measure = 'hips'   and (min_cm < 60 or max_cm > 190))
   or (measure = 'inseam' and (min_cm < 55 or max_cm > 100))
   or (measure = 'foot'   and (min_cm < 18 or max_cm > 35))
