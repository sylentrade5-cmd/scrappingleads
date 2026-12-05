// Definisi kategori bisnis: tag OpenStreetMap, kata kunci pencarian, dan label.
module.exports = {
  hotel: {
    label: 'Hotel',
    osm: ['["tourism"="hotel"]', '["tourism"="motel"]', '["tourism"="resort"]', '["leisure"="resort"]'],
    keywords: ['hotel', 'resort'],
    google: 'hotel',
  },
  homestay: {
    label: 'Homestay & Guest House',
    osm: ['["tourism"="guest_house"]', '["tourism"="hostel"]', '["tourism"="chalet"]', '["tourism"="apartment"]'],
    keywords: ['homestay', 'guest house', 'villa', 'penginapan'],
    google: 'homestay',
  },
  restoran: {
    label: 'Restoran',
    osm: ['["amenity"="restaurant"]', '["amenity"="fast_food"]["cuisine"]'],
    keywords: ['restoran', 'rumah makan', 'resto'],
    google: 'restoran',
  },
  cafe: {
    label: 'Cafe & Coffee Shop',
    osm: ['["amenity"="cafe"]', '["shop"="coffee"]'],
    keywords: ['cafe', 'coffee shop', 'kedai kopi'],
    google: 'cafe',
  },
  tour: {
    label: 'Tour & Travel Agent',
    osm: ['["office"="travel_agent"]', '["shop"="travel_agency"]', '["tourism"="information"]["information"="office"]'],
    keywords: ['tour travel', 'travel agent', 'paket wisata', 'sewa mobil wisata'],
    google: 'tour travel agent',
  },
};
