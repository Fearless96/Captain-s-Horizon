// Real-world ports: [id, name, country, lat, lon, size(1-3)]
// size: 1 = small harbour, 2 = regional port, 3 = major hub (big shipyard, all ship classes)
const RAW = [
  ['rotterdam','Rotterdam','Netherlands',51.95,4.05,3],
  ['hamburg','Hamburg','Germany',53.54,9.97,3],
  ['southampton','Southampton','United Kingdom',50.90,-1.40,3],
  ['lehavre','Le Havre','France',49.48,0.11,2],
  ['aberdeen','Aberdeen','United Kingdom',57.14,-2.07,2],
  ['dublin','Dublin','Ireland',53.35,-6.20,2],
  ['bilbao','Bilbao','Spain',43.35,-3.05,2],
  ['lisbon','Lisbon','Portugal',38.70,-9.15,2],
  ['gibraltar','Gibraltar','Gibraltar',36.14,-5.35,1],
  ['barcelona','Barcelona','Spain',41.35,2.16,3],
  ['marseille','Marseille','France',43.30,5.36,2],
  ['genoa','Genoa','Italy',44.40,8.92,3],
  ['naples','Naples','Italy',40.84,14.26,2],
  ['venice','Venice','Italy',45.43,12.33,2],
  ['valletta','Valletta','Malta',35.90,14.51,1],
  ['piraeus','Piraeus','Greece',37.94,23.63,3],
  ['istanbul','Istanbul','Türkiye',41.00,28.98,3],
  ['alexandria','Alexandria','Egypt',31.20,29.88,2],
  ['portsaid','Port Said','Egypt',31.26,32.30,2],
  ['suez','Suez','Egypt',29.95,32.55,1],
  ['oslo','Oslo','Norway',59.90,10.74,2],
  ['bergen','Bergen','Norway',60.39,5.32,2],
  ['tromso','Tromsø','Norway',69.65,18.96,1],
  ['copenhagen','Copenhagen','Denmark',55.68,12.60,2],
  ['stockholm','Stockholm','Sweden',59.32,18.08,2],
  ['helsinki','Helsinki','Finland',60.16,24.95,2],
  ['gdansk','Gdańsk','Poland',54.40,18.67,2],
  ['stpetersburg','St. Petersburg','Russia',59.93,30.20,2],
  ['murmansk','Murmansk','Russia',68.97,33.08,1],
  ['reykjavik','Reykjavík','Iceland',64.15,-21.94,1],
  ['longyearbyen','Longyearbyen','Svalbard',78.22,15.65,1],
  ['pontadelgada','Ponta Delgada','Azores',37.74,-25.67,1],
  ['laspalmas','Las Palmas','Canary Islands',28.14,-15.42,2],
  ['casablanca','Casablanca','Morocco',33.61,-7.61,2],
  ['dakar','Dakar','Senegal',14.68,-17.43,2],
  ['lagos','Lagos','Nigeria',6.43,3.39,2],
  ['luanda','Luanda','Angola',-8.80,13.23,1],
  ['capetown','Cape Town','South Africa',-33.91,18.43,3],
  ['durban','Durban','South Africa',-29.87,31.03,3],
  ['portlouis','Port Louis','Mauritius',-20.16,57.50,1],
  ['mombasa','Mombasa','Kenya',-4.06,39.67,2],
  ['djibouti','Djibouti','Djibouti',11.60,43.14,1],
  ['jeddah','Jeddah','Saudi Arabia',21.48,39.17,3],
  ['dubai','Dubai (Jebel Ali)','UAE',25.01,55.06,3],
  ['muscat','Muscat','Oman',23.62,58.57,1],
  ['karachi','Karachi','Pakistan',24.84,66.98,2],
  ['mumbai','Mumbai','India',18.94,72.84,3],
  ['colombo','Colombo','Sri Lanka',6.95,79.84,2],
  ['chennai','Chennai','India',13.10,80.30,2],
  ['chittagong','Chattogram','Bangladesh',22.30,91.80,1],
  ['singapore','Singapore','Singapore',1.26,103.84,3],
  ['portklang','Port Klang','Malaysia',3.00,101.39,2],
  ['jakarta','Jakarta','Indonesia',-6.10,106.88,2],
  ['laemchabang','Laem Chabang','Thailand',13.08,100.88,2],
  ['hochiminh','Ho Chi Minh City','Vietnam',10.77,106.70,2],
  ['manila','Manila','Philippines',14.60,120.96,2],
  ['hongkong','Hong Kong','China',22.29,114.17,3],
  ['kaohsiung','Kaohsiung','Taiwan',22.61,120.28,2],
  ['shanghai','Shanghai','China',31.23,121.49,3],
  ['qingdao','Qingdao','China',36.07,120.32,2],
  ['busan','Busan','South Korea',35.10,129.04,3],
  ['tokyo','Tokyo','Japan',35.62,139.78,3],
  ['osaka','Osaka','Japan',34.65,135.43,2],
  ['vladivostok','Vladivostok','Russia',43.11,131.88,1],
  ['darwin','Darwin','Australia',-12.47,130.84,1],
  ['fremantle','Fremantle','Australia',-32.05,115.74,2],
  ['melbourne','Melbourne','Australia',-37.84,144.93,2],
  ['sydney','Sydney','Australia',-33.86,151.21,3],
  ['brisbane','Brisbane','Australia',-27.38,153.17,2],
  ['noumea','Nouméa','New Caledonia',-22.27,166.44,1],
  ['auckland','Auckland','New Zealand',-36.84,174.77,2],
  ['wellington','Wellington','New Zealand',-41.28,174.78,1],
  ['suva','Suva','Fiji',-18.13,178.42,1],
  ['papeete','Papeete','French Polynesia',-17.53,-149.57,1],
  ['honolulu','Honolulu','USA',21.31,-157.87,2],
  ['dutchharbor','Dutch Harbor','USA',53.89,-166.54,1],
  ['anchorage','Anchorage','USA',61.22,-149.90,1],
  ['juneau','Juneau','USA',58.30,-134.42,1],
  ['vancouver','Vancouver','Canada',49.29,-123.11,3],
  ['seattle','Seattle','USA',47.60,-122.34,2],
  ['sanfrancisco','San Francisco','USA',37.80,-122.40,2],
  ['losangeles','Los Angeles','USA',33.74,-118.27,3],
  ['acapulco','Acapulco','Mexico',16.85,-99.90,1],
  ['balboa','Balboa (Panama)','Panama',8.95,-79.57,2],
  ['guayaquil','Guayaquil','Ecuador',-2.20,-79.90,1],
  ['puertoayora','Puerto Ayora','Galápagos',-0.74,-90.31,1],
  ['callao','Callao','Peru',-12.05,-77.15,2],
  ['valparaiso','Valparaíso','Chile',-33.03,-71.63,2],
  ['puntaarenas','Punta Arenas','Chile',-53.16,-70.91,1],
  ['ushuaia','Ushuaia','Argentina',-54.81,-68.30,1],
  ['buenosaires','Buenos Aires','Argentina',-34.60,-58.37,2],
  ['montevideo','Montevideo','Uruguay',-34.90,-56.21,2],
  ['santos','Santos','Brazil',-23.96,-46.31,3],
  ['rio','Rio de Janeiro','Brazil',-22.90,-43.17,2],
  ['salvador','Salvador','Brazil',-12.97,-38.51,1],
  ['cartagena','Cartagena','Colombia',10.40,-75.53,2],
  ['colon','Colón (Panama)','Panama',9.36,-79.90,2],
  ['kingston','Kingston','Jamaica',17.97,-76.79,1],
  ['laguaira','La Guaira','Venezuela',10.60,-66.93,1],
  ['sanjuan','San Juan','Puerto Rico',18.46,-66.10,2],
  ['havana','Havana','Cuba',23.14,-82.36,1],
  ['nassau','Nassau','Bahamas',25.08,-77.35,1],
  ['veracruz','Veracruz','Mexico',19.20,-96.13,1],
  ['houston','Houston','USA',29.73,-95.27,3],
  ['neworleans','New Orleans','USA',29.95,-90.06,2],
  ['miami','Miami','USA',25.77,-80.18,3],
  ['charleston','Charleston','USA',32.78,-79.93,2],
  ['newyork','New York','USA',40.69,-74.04,3],
  ['boston','Boston','USA',42.36,-71.05,2],
  ['halifax','Halifax','Canada',44.65,-63.57,2],
  ['stjohns','St. John\'s','Canada',47.56,-52.71,1],
  ['hamilton','Hamilton','Bermuda',32.29,-64.78,1],
  ['nuuk','Nuuk','Greenland',64.18,-51.72,1],
];

export const PORTS = RAW.map(([id, name, country, lat, lon, size]) => ({ id, name, country, lat, lon, size }));
export const PORT_BY_ID = Object.fromEntries(PORTS.map(p => [p.id, p]));

// Canal zones: entering the box charges a toll and limits speed.
export const CANALS = [
  { id: 'suez', name: 'Suez Canal', box: [29.9, 32.25, 31.35, 32.65], tollPerGT: 7.5, minToll: 900, speedKn: 8 },
  { id: 'panama', name: 'Panama Canal', box: [8.85, -80.0, 9.45, -79.45], tollPerGT: 6.0, minToll: 800, speedKn: 6 },
  { id: 'kiel', name: 'Kiel Canal', box: [53.85, 9.1, 54.4, 10.2], tollPerGT: 1.2, minToll: 150, speedKn: 8 },
];

// Narrow straits/canals carved into the land mask so they are navigable at map resolution.
export const CARVE = [
  [[35.95, -6.2], [36.0, -5.6], [36.1, -5.2]],              // Gibraltar
  [[40.05, 26.15], [40.35, 26.6], [40.75, 27.5], [40.95, 28.95], [41.1, 29.05], [41.25, 29.15]], // Dardanelles-Marmara-Bosphorus
  [[54.9, 10.9], [55.5, 11.0], [56.1, 11.6], [56.5, 11.4]],   // Great Belt
  [[55.3, 12.8], [55.68, 12.65], [56.1, 12.6]],              // Øresund
  [[31.4, 32.35], [31.26, 32.32], [30.6, 32.33], [30.0, 32.55], [29.85, 32.55]], // Suez
  [[9.5, -79.92], [9.3, -79.9], [9.1, -79.7], [8.9, -79.55], [8.75, -79.5]],      // Panama
  [[54.4, 10.2], [54.3, 9.9], [54.0, 9.4], [53.88, 9.1], [53.9, 8.7]],             // Kiel
  [[38.2, 15.62], [38.0, 15.62]],                            // Messina
  [[1.15, 103.5], [1.22, 103.85], [1.3, 104.2]],             // Singapore Strait
  [[59.4, 10.55], [59.7, 10.6], [59.9, 10.72]],              // Oslofjord
  [[59.25, 18.5], [59.32, 18.1]],                            // Stockholm approach
  [[45.2, 12.5], [45.42, 12.36]],                            // Venice lagoon
  [[51.95, 3.8], [51.95, 4.1]],                              // Maas
  [[53.85, 8.6], [53.55, 9.95]],                             // Elbe
  [[30.0, -89.3], [29.9, -89.9], [29.95, -90.06]],           // Mississippi
  [[29.3, -94.7], [29.73, -95.27]],                          // Houston ship channel
  [[-34.9, -56.5], [-34.6, -58.2]],                          // Río de la Plata
  [[31.0, 122.2], [31.23, 121.5]],                           // Yangtze mouth
  [[22.25, 113.9], [22.29, 114.17]],                         // Hong Kong
  [[47.9, -122.6], [47.6, -122.4]], [[48.3, -123.0], [49.29, -123.11]], // Puget/Georgia
  [[37.8, -122.6], [37.8, -122.4]],                          // Golden Gate
  [[59.95, 29.5], [59.93, 30.2]],                            // Neva
  [[-37.9, 144.9], [-38.3, 144.65]],                         // Port Phillip
  [[40.5, -73.9], [40.69, -74.04]],                          // New York harbour
  [[50.7, -1.3], [50.9, -1.4]],                              // Solent
  [[49.5, 0.0], [49.48, 0.11]],
  [[53.35, -6.0], [53.35, -6.2]],
  [[-54.9, -67.8], [-54.81, -68.3]],                          // Beagle channel
  [[-53.0, -70.5], [-53.16, -70.91]],
  [[43.2, 131.9], [43.11, 131.88]],
  [[61.0, -150.4], [61.22, -149.9]],
  [[58.2, -134.6], [58.3, -134.42]],
  [[-2.6, -80.2], [-2.2, -79.9]],
  [[13.0, 100.8], [13.08, 100.88]], [[10.4, 107.0], [10.77, 106.7]],
  [[-27.3, 153.3], [-27.38, 153.17]],
  [[22.2, 91.7], [22.3, 91.8]],
];
