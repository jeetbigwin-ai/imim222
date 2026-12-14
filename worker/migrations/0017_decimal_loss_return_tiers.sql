-- Close fractional-satang gaps between whole-THB loss-return bands.
-- Net loss is recorded to two decimal places, so each next band begins one satang
-- after the preceding band's inclusive upper bound.
UPDATE loss_return_tiers SET min_loss=10000.01 WHERE id='loss-tier-03';
UPDATE loss_return_tiers SET min_loss=50000.01 WHERE id='loss-tier-04';
UPDATE loss_return_tiers SET min_loss=100000.01 WHERE id='loss-tier-05';
UPDATE loss_return_tiers SET min_loss=500001.01 WHERE id='loss-tier-06';
