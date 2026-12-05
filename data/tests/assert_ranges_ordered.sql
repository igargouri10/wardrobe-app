-- Fails if any range has min > max (data-quality rule from design doc §1).
select *
from {{ ref('size_chart') }}
where chest_min_cm > chest_max_cm
   or waist_min_cm > waist_max_cm
