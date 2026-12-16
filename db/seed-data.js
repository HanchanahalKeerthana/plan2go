'use strict';
// Development seed data. Everything here is flagged is_seed / is_demo in the database
// so it is always distinguishable from real user content. Coordinates, fees and visit
// times are approximate and are for development only.
const destinations = [
  // slug, name, state, category, lat, lng, description
  ['bengaluru','Bengaluru','Karnataka','city',12.9716,77.5946,'Garden city and tech hub, a common starting point for trips across South India.'],
  ['hubballi','Hubballi','Karnataka','city',15.3647,75.1240,'Commercial centre of north Karnataka with lakes and hill temples nearby.'],
  ['mysuru','Mysuru','Karnataka','heritage',12.2958,76.6394,'City of palaces, markets and the Chamundi hills.'],
  ['hampi','Hampi','Karnataka','heritage',15.3350,76.4600,'Boulder-strewn ruins of the Vijayanagara empire beside the Tungabhadra river.'],
  ['gokarna','Gokarna','Karnataka','beaches',14.5479,74.3188,'Temple town with a string of quiet beaches.'],
  ['coorg','Coorg','Karnataka','forests',12.4244,75.7382,'Coffee hills, waterfalls and cool misty mornings.'],
  ['chikmagalur','Chikmagalur','Karnataka','forests',13.3161,75.7720,'Coffee estates and the highest peaks of Karnataka.'],
  ['goa','Goa','Goa','beaches',15.4909,73.8278,'Beaches, old churches and a relaxed coastal pace.'],
  ['munnar','Munnar','Kerala','mountains',10.0889,77.0595,'Rolling tea terraces and cool high-range viewpoints.'],
  ['kochi','Kochi','Kerala','heritage',9.9312,76.2673,'Historic port city of fishing nets, spice markets and old quarters.'],
  ['varkala','Varkala','Kerala','beaches',8.7379,76.7163,'Red cliffs above the Arabian Sea with a lively cliff path.'],
  ['ooty','Ooty','Tamil Nadu','mountains',11.4102,76.6950,'Hill station of gardens, lakes and toy-train rides.'],
  ['jaipur','Jaipur','Rajasthan','heritage',26.9124,75.7873,'The Pink City: forts, palaces and bazaars.'],
  ['udaipur','Udaipur','Rajasthan','heritage',24.5854,73.7125,'Lakeside palaces and old-town lanes.'],
  ['jaisalmer','Jaisalmer','Rajasthan','deserts',26.9157,70.9083,'Golden fort city at the edge of the Thar desert.'],
  ['manali','Manali','Himachal Pradesh','mountains',32.2396,77.1887,'Mountain town for snow, valleys and high passes.'],
  ['spiti-valley','Spiti Valley','Himachal Pradesh','mountains',32.2276,78.0710,'High-altitude desert valley with monasteries and very big skies.']
];

const places = [
  // destination slug, name, category, lat, lng, fee INR (approx, per person), hours, description
  ['bengaluru','Lalbagh Botanical Garden','garden',12.9507,77.5848,30,2,'Historic botanical garden with a glass house and old trees.'],
  ['bengaluru','Cubbon Park','garden',12.9763,77.5929,0,1.5,'Large green lung in the centre of the city.'],
  ['bengaluru','Bangalore Palace','heritage',12.9988,77.5921,280,1.5,'Tudor-style palace with wood-panelled halls.'],
  ['hubballi','Unkal Lake','lake',15.3750,75.1015,0,1,'City lake with a promenade and a statue of Swami Vivekananda.'],
  ['hubballi','Nrupatunga Betta','viewpoint',15.3586,75.1218,0,1,'Hilltop viewpoint over the city.'],
  ['mysuru','Mysore Palace','heritage',12.3052,76.6552,100,2.5,'Grand royal palace, lit up on Sunday evenings.'],
  ['mysuru','Chamundi Hills','temple',12.2724,76.6700,0,2,'Hill temple with a giant Nandi statue and city views.'],
  ['mysuru','Brindavan Gardens','garden',12.4244,76.5726,100,2,'Terraced gardens below the Krishnaraja Sagara dam.'],
  ['mysuru','St Philomena\'s Church','heritage',12.3172,76.6528,0,0.75,'Neo-Gothic cathedral with tall twin spires.'],
  ['hampi','Virupaksha Temple','temple',15.3350,76.4600,0,1.5,'Living temple at the head of Hampi Bazaar.'],
  ['hampi','Vittala Temple','heritage',15.3436,76.4750,40,2,'Famous for its stone chariot and musical pillars.'],
  ['hampi','Lotus Mahal','heritage',15.3359,76.4690,40,1,'Elegant pavilion inside the Zenana Enclosure.'],
  ['hampi','Matanga Hill','viewpoint',15.3404,76.4694,0,1.5,'Sunrise viewpoint over the ruins.'],
  ['hampi','Anjanadri Hill','temple',15.3541,76.4903,0,2,'Hilltop Hanuman temple reached by about 570 steps.'],
  ['gokarna','Om Beach','beach',14.5301,74.3185,0,2.5,'Beach shaped like the Om symbol.'],
  ['gokarna','Kudle Beach','beach',14.5393,74.3174,0,2.5,'Long curved beach with shacks and sunsets.'],
  ['gokarna','Mahabaleshwar Temple','temple',14.5442,74.3181,0,1,'Ancient Shiva temple in the town centre.'],
  ['gokarna','Half Moon Beach','beach',14.5200,74.3170,0,2,'Quiet beach reached by a short trek.'],
  ['coorg','Abbey Falls','nature',12.4549,75.7261,15,1.5,'Waterfall tucked in a coffee plantation.'],
  ['coorg','Raja\'s Seat','viewpoint',12.4182,75.7393,10,1,'Garden viewpoint over the valley, popular at sunset.'],
  ['coorg','Dubare Elephant Camp','wildlife',12.3908,75.9033,20,3,'Riverside elephant camp on the Cauvery.'],
  ['coorg','Talacauvery','temple',12.3836,75.4963,0,1.5,'Source of the Cauvery river on Brahmagiri hill.'],
  ['coorg','Madikeri Fort','heritage',12.4228,75.7390,0,1,'Old fort with a small museum inside.'],
  ['chikmagalur','Mullayanagiri Peak','mountains',13.3920,75.7201,0,3,'Highest peak in Karnataka, reached by a short climb.'],
  ['chikmagalur','Baba Budangiri','nature',13.4000,75.7500,0,2,'Hill range with shrines and coffee-country views.'],
  ['chikmagalur','Kemmanagundi','viewpoint',13.5600,75.7600,10,2,'Hill station with gardens and waterfalls.'],
  ['goa','Basilica of Bom Jesus','heritage',15.5009,73.9116,0,1,'UNESCO-listed baroque church in Old Goa.'],
  ['goa','Fort Aguada','heritage',15.4925,73.7737,25,1.5,'17th-century Portuguese fort and lighthouse.'],
  ['goa','Baga Beach','beach',15.5553,73.7517,0,3,'Busy beach with water sports and nightlife.'],
  ['goa','Dudhsagar Falls','nature',15.3144,74.3143,0,4,'Four-tiered waterfall on the Goa-Karnataka border.'],
  ['goa','Palolem Beach','beach',15.0100,74.0232,0,3,'Crescent beach in south Goa.'],
  ['munnar','Eravikulam National Park','wildlife',10.1900,77.0600,200,3,'Home of the Nilgiri tahr, with rolling grassland.'],
  ['munnar','Mattupetty Dam','lake',10.1058,77.1245,20,1.5,'Reservoir with boating and views of tea hills.'],
  ['munnar','Tea Museum','museum',10.0845,77.0653,125,1,'Museum on the history of tea in the high range.'],
  ['munnar','Top Station','viewpoint',10.1203,77.2342,0,1.5,'Highest point on the Munnar-Kodaikanal road.'],
  ['kochi','Chinese Fishing Nets','heritage',9.9658,76.2421,0,1,'Cantilevered nets on the Fort Kochi waterfront.'],
  ['kochi','Mattancherry Palace','museum',9.9577,76.2594,5,1,'Dutch palace with Kerala murals.'],
  ['kochi','Jew Town','heritage',9.9570,76.2595,0,1.5,'Antique shops and spice lanes around the synagogue.'],
  ['kochi','Marine Drive','city',9.9816,76.2750,0,1,'Waterfront promenade at the city centre.'],
  ['varkala','Papanasam Beach','beach',8.7326,76.7041,0,2,'Holy beach below the cliff.'],
  ['varkala','Varkala Cliff','viewpoint',8.7339,76.7036,0,2,'Cliff path lined with cafes over the sea.'],
  ['varkala','Janardhana Swamy Temple','temple',8.7354,76.7075,0,1,'About 2,000-year-old temple near the beach.'],
  ['ooty','Government Botanical Garden','garden',11.4204,76.7114,50,2,'Terraced gardens laid out in 1848.'],
  ['ooty','Doddabetta Peak','viewpoint',11.4005,76.7358,10,1.5,'Highest peak in the Nilgiris.'],
  ['ooty','Ooty Lake','lake',11.4086,76.6845,15,1.5,'Boating lake at the heart of town.'],
  ['ooty','Rose Garden','garden',11.4073,76.7076,30,1.5,'Terraced garden with thousands of rose varieties.'],
  ['jaipur','Amber Fort','heritage',26.9855,75.8513,100,3,'Hilltop fort-palace with mirrored halls.'],
  ['jaipur','Hawa Mahal','heritage',26.9239,75.8267,50,1,'Palace of Winds with its honeycomb facade.'],
  ['jaipur','City Palace','museum',26.9258,75.8237,200,2,'Royal residence with museums and courtyards.'],
  ['jaipur','Jantar Mantar','heritage',26.9247,75.8246,50,1,'Astronomical observatory of giant instruments.'],
  ['jaipur','Nahargarh Fort','viewpoint',26.9373,75.8155,50,2,'Hill fort with sunset views over the city.'],
  ['udaipur','City Palace Udaipur','museum',24.5764,73.6835,300,2.5,'Palace complex on the shore of Lake Pichola.'],
  ['udaipur','Lake Pichola','lake',24.5724,73.6794,400,1.5,'Boat rides past island palaces.'],
  ['udaipur','Jagdish Temple','temple',24.5801,73.6836,0,0.75,'Indo-Aryan temple in the old town.'],
  ['udaipur','Saheliyon Ki Bari','garden',24.5995,73.6869,10,1,'Fountain garden built for royal ladies.'],
  ['jaisalmer','Jaisalmer Fort','heritage',26.9124,70.9126,0,2.5,'Living fort with shops and homes inside its walls.'],
  ['jaisalmer','Sam Sand Dunes','desert',26.8290,70.5490,0,3,'Dunes for camel rides and desert sunsets.'],
  ['jaisalmer','Patwon Ki Haveli','heritage',26.9139,70.9143,100,1,'Cluster of ornate merchant mansions.'],
  ['jaisalmer','Gadisar Lake','lake',26.9068,70.9108,0,1,'Old rainwater lake with ghats and temples.'],
  ['manali','Solang Valley','adventure',32.3170,77.1580,0,3,'Valley for paragliding, zorbing and snow play.'],
  ['manali','Hadimba Temple','temple',32.2485,77.1807,0,1,'Wooden temple in a cedar forest.'],
  ['manali','Rohtang Pass','mountains',32.3716,77.2466,550,4,'High pass that needs a permit; seasonal.'],
  ['manali','Old Manali','city',32.2565,77.1830,0,2,'Cafes, bridges and mountain views.'],
  ['spiti-valley','Key Monastery','temple',32.2976,78.0107,0,1.5,'Hilltop Tibetan Buddhist monastery above Kaza.'],
  ['spiti-valley','Chandratal Lake','lake',32.4762,77.6178,0,3,'High-altitude crescent lake, open in summer.'],
  ['spiti-valley','Kibber Village','nature',32.3294,78.0105,0,1.5,'One of the highest villages with motorable road.'],
  ['spiti-valley','Dhankar Monastery','temple',32.0903,78.2089,0,1.5,'Cliffside monastery overlooking the confluence of two rivers.']
];

// Sample community posts (image files do not exist yet; the UI shows the designed placeholder)
const posts = [
  ['hampi','Virupaksha Temple','Sunrise over the boulders is worth the early start. Bring water and sunscreen.','meera_k'],
  ['gokarna','Kudle Beach','Quiet end of the beach on a weekday. The shacks near the rocks have the best sunset view.','arjun_h'],
  ['coorg','Abbey Falls','Mist before nine, coffee estates after. Go early to avoid the crowds.','sana_p'],
  ['spiti-valley','Key Monastery','Last light on the monastery. The road in is rough, so plan an extra day.','rohan_b'],
  ['munnar','Top Station','Tea terraces from a viewpoint few people mention. Clouds roll in by noon.','divya_m'],
  ['jaisalmer','Patwon Ki Haveli','Fort lanes before the crowds arrive. The carved balconies are stunning.','kabir_s'],
  ['varkala','Varkala Cliff','Cliff walk at golden hour, then dinner at one of the cafes.','meera_k'],
  ['hampi','Matanga Hill','Climb before sunrise and you will have the view to yourself.','arjun_h']
];

// Sample users. Password for all demo accounts is printed by the seed script.
const demoUsers = [
  ['meera_k','meera@demo.plan2go.local','1996-03-14','female','Mysuru',['heritage','temple','garden']],
  ['arjun_h','arjun@demo.plan2go.local','1994-08-02','male','Hubballi',['beach','heritage','adventure']],
  ['sana_p','sana@demo.plan2go.local','1998-11-21','female','Pune',['nature','adventure','mountains']],
  ['rohan_b','rohan@demo.plan2go.local','1992-05-30','male','Bengaluru',['mountains','adventure','temple']],
  ['divya_m','divya@demo.plan2go.local','1999-01-09','female','Chennai',['nature','garden','lake']],
  ['kabir_s','kabir@demo.plan2go.local','1990-12-17','male','Delhi',['heritage','desert','museum']]
];

module.exports = { destinations, places, posts, demoUsers };
