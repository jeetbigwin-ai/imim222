-- V10.2 game catalog categories. Existing lottery rows are normalized to the public 3D lottery category.
INSERT OR IGNORE INTO game_categories (id,code,name,sort_order,is_visible) VALUES
 ('cat-fishing','fishing','Fishing',3,1),
 ('cat-sports','sports','Sports',4,1),
 ('cat-baccarat','baccarat','Baccarat',5,1);
-- Legacy `lottery` rows are retained as a compatibility alias; the player UI groups them under the lottery tab.
