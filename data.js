'use strict';
// Default lists, loaded on first use. Spellings are intentional: do not correct them.
// "Bread Upma" appears twice in the source list and is kept once here.
const DEFAULT_BREAKFAST = {
  'Upma Varieties': [
    'Rava Upma', 'Biyyam Rava Upma (Rice Rava)', 'Godhuma Rava Upma (Wheat Rava)', 'Semiya Upma',
    'Vegetable Atukula Upma(Poha)', 'Bread Upma', 'Vegetable Oats Upma', 'Ragi Upma',
    'Korra Upma (Foxtail Millet)', 'Samai Upma (Little Millet)', 'Arisi Upma', 'Vegetable Rava Kichadi',
    'Semiya Kichadi', 'house(sooji)', 'Saghu biyam upma', 'Puli upma', 'Uggani'
  ],
  'Idli Varieties': [
    'Plain Idli', 'Mini Idli', 'Sambar Idli', 'Kanchipuram Idli', 'Rava Idli', 'Vegetable Rava Idli',
    'Ragi Idli', 'Oats Idli', 'Millet Idli', 'Korra Idli', 'Thinai Idli', 'Carrot Idli', 'Beetroot Idli',
    'Spinach Idli', 'Podi Idli', 'Ghee Podi Idli', 'Thatte Idli', 'Mallige Idli', 'Saghu Biyam Idli', 'Masala Idli'
  ],
  'Dosa Varieties': [
    'Plain Dosa', 'Masala Dosa', 'Onion Dosa', 'Rava Dosa', 'Wheat Dosa', 'Ragi Dosa', 'Pesarattu',
    'Pesarattu Upma', 'Karam Dosa', 'Erra Karam Dosa', 'Set Dosa', 'Kal Dosa', 'Ghee Roast Dosa',
    'Paper Roast Dosa', 'Tomato Dosa', 'Vegetable Dosa', 'Onion Uttapam', 'Tomato Uttapam',
    'Vegetable Uttapam', 'Oats Dosa', 'Millet Dosa', 'Jonna Dosa', 'Kambu Dosa', 'Adai Dosa', 'Keerai Adai',
    'Mixed Dal Dosa', 'Sprouted Green Gram Dosa', 'Kuthiraivali Dosa', 'Mysore Masala Dosa'
  ],
  'Pongal Varieties': [
    'Ven Pongal', 'Milagu Pongal', 'Ghee Pongal', 'Vegetable Pongal', 'Rava Pongal', 'Wheat Rava Pongal',
    'Thinai Pongal', 'Varagu Pongal', 'Millet Pongal', 'Sakkarai Pongal'
  ],
  'Other': [
    'Punugulu', 'Sweet paniyaram', 'Gunta Ponganalu', 'Rava Paniyaram', 'Millet Paniyaram', 'Rotti',
    'Sambar Vada', 'Ragi Koozh', 'Kambu Koozh', 'Vegitable sandwich'
  ]
};

const DEFAULT_SPECIAL = [
  'Parupu Puttu', 'Semmiya Puttu', 'Plain Puttu', 'Tabilabilla', 'Sastrallu', 'idiyapam', 'poori',
  'chapathi', 'Jonna Rotti', 'Vegetable Paratha'
];
