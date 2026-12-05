// Simplified from Istanbul district GeoJSON boundaries derived from OpenStreetMap data.
// Source: https://github.com/ozanyerli/istanbul-districts-geojson
// Simplification tolerance: ~0.0008 degrees, preserving district-level borders for service coverage UI.
export type DistrictBoundaryPoint = { lat: number; lng: number };

export type IstanbulDistrict = {
  id: string;
  name: string;
  district: string;
  hubCode: string;
  technicianCapacityPerDay: number;
  pickupCapacityPerDay: number;
  center: DistrictBoundaryPoint;
  boundaryName: string;
};

export const ISTANBUL_DISTRICTS: IstanbulDistrict[] = [
  {
    "id": "34:adalar",
    "name": "Adalar",
    "district": "Adalar",
    "hubCode": "IST-ADA",
    "technicianCapacityPerDay": 2,
    "pickupCapacityPerDay": 4,
    "center": {
      "lat": 40.85493,
      "lng": 29.120156
    },
    "boundaryName": "Adalar"
  },
  {
    "id": "34:sile",
    "name": "Şile",
    "district": "Şile",
    "hubCode": "IST-SIL",
    "technicianCapacityPerDay": 2,
    "pickupCapacityPerDay": 4,
    "center": {
      "lat": 41.09012,
      "lng": 29.642275
    },
    "boundaryName": "Şile"
  },
  {
    "id": "34:silivri",
    "name": "Silivri",
    "district": "Silivri",
    "hubCode": "IST-SIL",
    "technicianCapacityPerDay": 2,
    "pickupCapacityPerDay": 4,
    "center": {
      "lat": 41.183018,
      "lng": 28.194888
    },
    "boundaryName": "Silivri"
  },
  {
    "id": "34:buyukcekmece",
    "name": "Büyükçekmece",
    "district": "Büyükçekmece",
    "hubCode": "IST-BUY",
    "technicianCapacityPerDay": 5,
    "pickupCapacityPerDay": 9,
    "center": {
      "lat": 41.053705,
      "lng": 28.54055
    },
    "boundaryName": "Büyükçekmece"
  },
  {
    "id": "34:catalca",
    "name": "Çatalca",
    "district": "Çatalca",
    "hubCode": "IST-CAT",
    "technicianCapacityPerDay": 2,
    "pickupCapacityPerDay": 4,
    "center": {
      "lat": 41.330881,
      "lng": 28.299274
    },
    "boundaryName": "Çatalca"
  },
  {
    "id": "34:tuzla",
    "name": "Tuzla",
    "district": "Tuzla",
    "hubCode": "IST-TUZ",
    "technicianCapacityPerDay": 5,
    "pickupCapacityPerDay": 9,
    "center": {
      "lat": 40.863123,
      "lng": 29.333867
    },
    "boundaryName": "Tuzla"
  },
  {
    "id": "34:pendik",
    "name": "Pendik",
    "district": "Pendik",
    "hubCode": "IST-PEN",
    "technicianCapacityPerDay": 5,
    "pickupCapacityPerDay": 9,
    "center": {
      "lat": 40.947541,
      "lng": 29.350198
    },
    "boundaryName": "Pendik"
  },
  {
    "id": "34:sultanbeyli",
    "name": "Sultanbeyli",
    "district": "Sultanbeyli",
    "hubCode": "IST-SUL",
    "technicianCapacityPerDay": 5,
    "pickupCapacityPerDay": 9,
    "center": {
      "lat": 40.962925,
      "lng": 29.274119
    },
    "boundaryName": "Sultanbeyli"
  },
  {
    "id": "34:kartal",
    "name": "Kartal",
    "district": "Kartal",
    "hubCode": "IST-KAR",
    "technicianCapacityPerDay": 5,
    "pickupCapacityPerDay": 9,
    "center": {
      "lat": 40.908371,
      "lng": 29.203565
    },
    "boundaryName": "Kartal"
  },
  {
    "id": "34:sancaktepe",
    "name": "Sancaktepe",
    "district": "Sancaktepe",
    "hubCode": "IST-SAN",
    "technicianCapacityPerDay": 5,
    "pickupCapacityPerDay": 9,
    "center": {
      "lat": 41.004613,
      "lng": 29.257893
    },
    "boundaryName": "Sancaktepe"
  },
  {
    "id": "34:cekmekoy",
    "name": "Çekmeköy",
    "district": "Çekmeköy",
    "hubCode": "IST-CEK",
    "technicianCapacityPerDay": 5,
    "pickupCapacityPerDay": 9,
    "center": {
      "lat": 41.07618,
      "lng": 29.276477
    },
    "boundaryName": "Çekmeköy"
  },
  {
    "id": "34:maltepe-kartal",
    "name": "Maltepe",
    "district": "Maltepe",
    "hubCode": "IST-MAL",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 40.945513,
      "lng": 29.156727
    },
    "boundaryName": "Maltepe"
  },
  {
    "id": "34:kadikoy-moda",
    "name": "Kadıköy",
    "district": "Kadıköy",
    "hubCode": "IST-KAD",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 40.975734,
      "lng": 29.049066
    },
    "boundaryName": "Kadıköy"
  },
  {
    "id": "34:atasehir-kozyatagi",
    "name": "Ataşehir",
    "district": "Ataşehir",
    "hubCode": "IST-ATA",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 40.983004,
      "lng": 29.13209
    },
    "boundaryName": "Ataşehir"
  },
  {
    "id": "34:uskudar",
    "name": "Üsküdar",
    "district": "Üsküdar",
    "hubCode": "IST-USK",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 41.026977,
      "lng": 29.050395
    },
    "boundaryName": "Üsküdar"
  },
  {
    "id": "34:umraniye",
    "name": "Ümraniye",
    "district": "Ümraniye",
    "hubCode": "IST-UMR",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 41.029976,
      "lng": 29.12525
    },
    "boundaryName": "Ümraniye"
  },
  {
    "id": "34:beykoz",
    "name": "Beykoz",
    "district": "Beykoz",
    "hubCode": "IST-BEY",
    "technicianCapacityPerDay": 5,
    "pickupCapacityPerDay": 9,
    "center": {
      "lat": 41.150224,
      "lng": 29.205136
    },
    "boundaryName": "Beykoz"
  },
  {
    "id": "34:beyoglu-karakoy",
    "name": "Beyoğlu",
    "district": "Beyoğlu",
    "hubCode": "IST-BEY",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 41.042456,
      "lng": 28.964747
    },
    "boundaryName": "Beyoğlu"
  },
  {
    "id": "34:besiktas-levent",
    "name": "Beşiktaş",
    "district": "Beşiktaş",
    "hubCode": "IST-BES",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 41.069294,
      "lng": 29.018493
    },
    "boundaryName": "Beşiktaş"
  },
  {
    "id": "34:kagithane",
    "name": "Kağıthane",
    "district": "Kağıthane",
    "hubCode": "IST-KAG",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 41.08628,
      "lng": 28.975557
    },
    "boundaryName": "Kağıthane"
  },
  {
    "id": "34:sariyer-maslak",
    "name": "Sarıyer",
    "district": "Sarıyer",
    "hubCode": "IST-SAR",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 41.18553,
      "lng": 29.033514
    },
    "boundaryName": "Sarıyer"
  },
  {
    "id": "34:sisli-nisantasi",
    "name": "Şişli",
    "district": "Şişli",
    "hubCode": "IST-SIS",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 41.058133,
      "lng": 28.990287
    },
    "boundaryName": "Şişli"
  },
  {
    "id": "34:arnavutkoy",
    "name": "Arnavutköy",
    "district": "Arnavutköy",
    "hubCode": "IST-ARN",
    "technicianCapacityPerDay": 5,
    "pickupCapacityPerDay": 9,
    "center": {
      "lat": 41.218373,
      "lng": 28.671857
    },
    "boundaryName": "Arnavutköy"
  },
  {
    "id": "34:avcilar",
    "name": "Avcılar",
    "district": "Avcılar",
    "hubCode": "IST-AVC",
    "technicianCapacityPerDay": 5,
    "pickupCapacityPerDay": 9,
    "center": {
      "lat": 41.028245,
      "lng": 28.711539
    },
    "boundaryName": "Avcılar"
  },
  {
    "id": "34:bahcelievler",
    "name": "Bahçelievler",
    "district": "Bahçelievler",
    "hubCode": "IST-BAH",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 41.013796,
      "lng": 28.838081
    },
    "boundaryName": "Bahçelievler"
  },
  {
    "id": "34:bakirkoy-florya",
    "name": "Bakırköy",
    "district": "Bakırköy",
    "hubCode": "IST-BAK",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 40.974334,
      "lng": 28.835203
    },
    "boundaryName": "Bakırköy"
  },
  {
    "id": "34:bayrampasa",
    "name": "Bayrampaşa",
    "district": "Bayrampaşa",
    "hubCode": "IST-BAY",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 41.048014,
      "lng": 28.901374
    },
    "boundaryName": "Bayrampaşa"
  },
  {
    "id": "34:bagcilar",
    "name": "Bağcılar",
    "district": "Bağcılar",
    "hubCode": "IST-BAG",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 41.039558,
      "lng": 28.844089
    },
    "boundaryName": "Bağcılar"
  },
  {
    "id": "34:basaksehir",
    "name": "Başakşehir",
    "district": "Başakşehir",
    "hubCode": "IST-BAS",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 41.098826,
      "lng": 28.734544
    },
    "boundaryName": "Başakşehir"
  },
  {
    "id": "34:beylikduzu",
    "name": "Beylikdüzü",
    "district": "Beylikdüzü",
    "hubCode": "IST-BEY",
    "technicianCapacityPerDay": 5,
    "pickupCapacityPerDay": 9,
    "center": {
      "lat": 40.974211,
      "lng": 28.651486
    },
    "boundaryName": "Beylikdüzü"
  },
  {
    "id": "34:esenler",
    "name": "Esenler",
    "district": "Esenler",
    "hubCode": "IST-ESE",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 41.054114,
      "lng": 28.869697
    },
    "boundaryName": "Esenler"
  },
  {
    "id": "34:esenyurt",
    "name": "Esenyurt",
    "district": "Esenyurt",
    "hubCode": "IST-ESE",
    "technicianCapacityPerDay": 5,
    "pickupCapacityPerDay": 9,
    "center": {
      "lat": 41.051134,
      "lng": 28.663414
    },
    "boundaryName": "Esenyurt"
  },
  {
    "id": "34:eyupsultan",
    "name": "Eyüpsultan",
    "district": "Eyüpsultan",
    "hubCode": "IST-EYU",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 41.155129,
      "lng": 28.894272
    },
    "boundaryName": "Eyüpsultan"
  },
  {
    "id": "34:fatih-sultanahmet",
    "name": "Fatih",
    "district": "Fatih",
    "hubCode": "IST-FAT",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 41.0098,
      "lng": 28.949303
    },
    "boundaryName": "Fatih"
  },
  {
    "id": "34:gaziosmanpasa",
    "name": "Gaziosmanpaşa",
    "district": "Gaziosmanpaşa",
    "hubCode": "IST-GAZ",
    "technicianCapacityPerDay": 5,
    "pickupCapacityPerDay": 9,
    "center": {
      "lat": 41.066787,
      "lng": 28.919274
    },
    "boundaryName": "Gaziosmanpaşa"
  },
  {
    "id": "34:gungoren",
    "name": "Güngören",
    "district": "Güngören",
    "hubCode": "IST-GUN",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 41.02051,
      "lng": 28.880682
    },
    "boundaryName": "Güngören"
  },
  {
    "id": "34:sultangazi",
    "name": "Sultangazi",
    "district": "Sultangazi",
    "hubCode": "IST-SUL",
    "technicianCapacityPerDay": 5,
    "pickupCapacityPerDay": 9,
    "center": {
      "lat": 41.123235,
      "lng": 28.88142
    },
    "boundaryName": "Sultangazi"
  },
  {
    "id": "34:zeytinburnu",
    "name": "Zeytinburnu",
    "district": "Zeytinburnu",
    "hubCode": "IST-ZEY",
    "technicianCapacityPerDay": 7,
    "pickupCapacityPerDay": 12,
    "center": {
      "lat": 40.993932,
      "lng": 28.902597
    },
    "boundaryName": "Zeytinburnu"
  },
  {
    "id": "34:kucukcekmece",
    "name": "Küçükçekmece",
    "district": "Küçükçekmece",
    "hubCode": "IST-KUC",
    "technicianCapacityPerDay": 5,
    "pickupCapacityPerDay": 9,
    "center": {
      "lat": 41.000613,
      "lng": 28.783435
    },
    "boundaryName": "Küçükçekmece"
  }
];

export const ISTANBUL_DISTRICT_BOUNDARIES: Record<string, DistrictBoundaryPoint[]> = {
  "Adalar": [
    {
      "lat": 40.8380721,
      "lng": 29.1236073
    },
    {
      "lat": 40.8381835,
      "lng": 29.1147076
    },
    {
      "lat": 40.8391296,
      "lng": 29.1127282
    },
    {
      "lat": 40.8416453,
      "lng": 29.112098
    },
    {
      "lat": 40.8418163,
      "lng": 29.1099481
    },
    {
      "lat": 40.8463786,
      "lng": 29.1146815
    },
    {
      "lat": 40.8533873,
      "lng": 29.1103288
    },
    {
      "lat": 40.8554162,
      "lng": 29.1119121
    },
    {
      "lat": 40.8578562,
      "lng": 29.1113348
    },
    {
      "lat": 40.8596926,
      "lng": 29.1130359
    },
    {
      "lat": 40.8609224,
      "lng": 29.1072404
    },
    {
      "lat": 40.8622029,
      "lng": 29.114538
    },
    {
      "lat": 40.8644908,
      "lng": 29.1154236
    },
    {
      "lat": 40.8669545,
      "lng": 29.1139445
    },
    {
      "lat": 40.8708345,
      "lng": 29.1155649
    },
    {
      "lat": 40.8751019,
      "lng": 29.1292132
    },
    {
      "lat": 40.8750223,
      "lng": 29.1342776
    },
    {
      "lat": 40.8718198,
      "lng": 29.1385917
    },
    {
      "lat": 40.8697963,
      "lng": 29.1390508
    },
    {
      "lat": 40.8600404,
      "lng": 29.130669
    },
    {
      "lat": 40.8573416,
      "lng": 29.1261615
    },
    {
      "lat": 40.853909,
      "lng": 29.1251915
    },
    {
      "lat": 40.8462516,
      "lng": 29.1265929
    },
    {
      "lat": 40.8440371,
      "lng": 29.1242938
    },
    {
      "lat": 40.8399731,
      "lng": 29.1251447
    },
    {
      "lat": 40.8379157,
      "lng": 29.1237771
    }
  ],
  "Şile": [
    {
      "lat": 41.1553569,
      "lng": 29.7313368
    },
    {
      "lat": 41.1559646,
      "lng": 29.7359028
    },
    {
      "lat": 41.158205,
      "lng": 29.7375329
    },
    {
      "lat": 41.1582005,
      "lng": 29.7408485
    },
    {
      "lat": 41.160028,
      "lng": 29.7424231
    },
    {
      "lat": 41.1600383,
      "lng": 29.7481356
    },
    {
      "lat": 41.1587527,
      "lng": 29.7502745
    },
    {
      "lat": 41.1601178,
      "lng": 29.7521405
    },
    {
      "lat": 41.1610124,
      "lng": 29.7511811
    },
    {
      "lat": 41.1614167,
      "lng": 29.7531527
    },
    {
      "lat": 41.158481,
      "lng": 29.7533639
    },
    {
      "lat": 41.157202,
      "lng": 29.7559956
    },
    {
      "lat": 41.1590311,
      "lng": 29.7586274
    },
    {
      "lat": 41.158978,
      "lng": 29.7633804
    },
    {
      "lat": 41.1605419,
      "lng": 29.7675876
    },
    {
      "lat": 41.1586798,
      "lng": 29.7765919
    },
    {
      "lat": 41.1571557,
      "lng": 29.7753421
    },
    {
      "lat": 41.1560293,
      "lng": 29.7766622
    },
    {
      "lat": 41.1584345,
      "lng": 29.7799272
    },
    {
      "lat": 41.1569901,
      "lng": 29.7811329
    },
    {
      "lat": 41.1575334,
      "lng": 29.7834035
    },
    {
      "lat": 41.1553865,
      "lng": 29.7894583
    },
    {
      "lat": 41.1517287,
      "lng": 29.7893527
    },
    {
      "lat": 41.1538823,
      "lng": 29.793269
    },
    {
      "lat": 41.153657,
      "lng": 29.7961644
    },
    {
      "lat": 41.1503968,
      "lng": 29.8061268
    },
    {
      "lat": 41.1480637,
      "lng": 29.8089519
    },
    {
      "lat": 41.147772,
      "lng": 29.812249
    },
    {
      "lat": 41.1434023,
      "lng": 29.8195434
    },
    {
      "lat": 41.1386417,
      "lng": 29.8459815
    },
    {
      "lat": 41.139174,
      "lng": 29.8504705
    },
    {
      "lat": 41.1399736,
      "lng": 29.8518154
    },
    {
      "lat": 41.1409496,
      "lng": 29.8514073
    },
    {
      "lat": 41.1393114,
      "lng": 29.8553413
    },
    {
      "lat": 41.1418236,
      "lng": 29.8521111
    },
    {
      "lat": 41.1413431,
      "lng": 29.8538388
    },
    {
      "lat": 41.1429775,
      "lng": 29.8554063
    },
    {
      "lat": 41.1436207,
      "lng": 29.8613244
    },
    {
      "lat": 41.1413582,
      "lng": 29.8644192
    },
    {
      "lat": 41.1425807,
      "lng": 29.8697979
    },
    {
      "lat": 41.1415574,
      "lng": 29.8705884
    },
    {
      "lat": 41.1420189,
      "lng": 29.8743451
    },
    {
      "lat": 41.1405608,
      "lng": 29.8733149
    },
    {
      "lat": 41.1388151,
      "lng": 29.8757039
    },
    {
      "lat": 41.142267,
      "lng": 29.884338
    },
    {
      "lat": 41.142037,
      "lng": 29.893496
    },
    {
      "lat": 41.143404,
      "lng": 29.895253
    },
    {
      "lat": 41.1429,
      "lng": 29.905078
    },
    {
      "lat": 41.1406601,
      "lng": 29.9076442
    },
    {
      "lat": 41.143301,
      "lng": 29.90951
    },
    {
      "lat": 41.142062,
      "lng": 29.912851
    },
    {
      "lat": 41.142608,
      "lng": 29.91661
    },
    {
      "lat": 41.1415455,
      "lng": 29.9181844
    },
    {
      "lat": 41.1396254,
      "lng": 29.9141502
    },
    {
      "lat": 41.1363637,
      "lng": 29.9162595
    },
    {
      "lat": 41.1248441,
      "lng": 29.9157647
    },
    {
      "lat": 41.1202676,
      "lng": 29.9101194
    },
    {
      "lat": 41.119019,
      "lng": 29.9119945
    },
    {
      "lat": 41.1204877,
      "lng": 29.9129772
    },
    {
      "lat": 41.1202769,
      "lng": 29.9144125
    },
    {
      "lat": 41.1188737,
      "lng": 29.9139938
    },
    {
      "lat": 41.1184269,
      "lng": 29.9117732
    },
    {
      "lat": 41.1118222,
      "lng": 29.9153055
    },
    {
      "lat": 41.1066965,
      "lng": 29.9137739
    },
    {
      "lat": 41.1006571,
      "lng": 29.9167045
    },
    {
      "lat": 41.098859,
      "lng": 29.9187286
    },
    {
      "lat": 41.0969422,
      "lng": 29.9296702
    },
    {
      "lat": 41.0985587,
      "lng": 29.9365137
    },
    {
      "lat": 41.0972501,
      "lng": 29.9391694
    },
    {
      "lat": 41.0974652,
      "lng": 29.9435943
    },
    {
      "lat": 41.0994057,
      "lng": 29.9466345
    },
    {
      "lat": 41.0987863,
      "lng": 29.954399
    },
    {
      "lat": 41.0940227,
      "lng": 29.9578855
    },
    {
      "lat": 41.0923325,
      "lng": 29.958148
    },
    {
      "lat": 41.089644,
      "lng": 29.9554458
    },
    {
      "lat": 41.0837102,
      "lng": 29.9572395
    },
    {
      "lat": 41.0827706,
      "lng": 29.9535705
    },
    {
      "lat": 41.0799408,
      "lng": 29.9541124
    },
    {
      "lat": 41.0836243,
      "lng": 29.941723
    },
    {
      "lat": 41.0866269,
      "lng": 29.9377394
    },
    {
      "lat": 41.0875919,
      "lng": 29.9316259
    },
    {
      "lat": 41.0863513,
      "lng": 29.9292426
    },
    {
      "lat": 41.0878832,
      "lng": 29.9192923
    },
    {
      "lat": 41.0861796,
      "lng": 29.9180205
    },
    {
      "lat": 41.0873868,
      "lng": 29.9174103
    },
    {
      "lat": 41.0878754,
      "lng": 29.9110803
    },
    {
      "lat": 41.0918702,
      "lng": 29.9047503
    },
    {
      "lat": 41.0908989,
      "lng": 29.9003367
    },
    {
      "lat": 41.0930163,
      "lng": 29.891256
    },
    {
      "lat": 41.0857565,
      "lng": 29.892114
    },
    {
      "lat": 41.0798442,
      "lng": 29.8863169
    },
    {
      "lat": 41.0710418,
      "lng": 29.8914213
    },
    {
      "lat": 41.0637352,
      "lng": 29.8919722
    },
    {
      "lat": 41.062575,
      "lng": 29.8909097
    },
    {
      "lat": 41.0629081,
      "lng": 29.8863428
    },
    {
      "lat": 41.0582768,
      "lng": 29.886815
    },
    {
      "lat": 41.0548259,
      "lng": 29.8804722
    },
    {
      "lat": 41.053052,
      "lng": 29.8810044
    },
    {
      "lat": 41.0513748,
      "lng": 29.8793482
    },
    {
      "lat": 41.0495954,
      "lng": 29.8805384
    },
    {
      "lat": 41.0466594,
      "lng": 29.8796138
    },
    {
      "lat": 41.0407047,
      "lng": 29.8806654
    },
    {
      "lat": 41.0419106,
      "lng": 29.8693248
    },
    {
      "lat": 41.0407072,
      "lng": 29.8670455
    },
    {
      "lat": 41.0379565,
      "lng": 29.8660198
    },
    {
      "lat": 41.036667,
      "lng": 29.8631707
    },
    {
      "lat": 41.0316811,
      "lng": 29.8610054
    },
    {
      "lat": 41.0296501,
      "lng": 29.8551935
    },
    {
      "lat": 41.0220355,
      "lng": 29.8457898
    },
    {
      "lat": 41.0220193,
      "lng": 29.8413316
    },
    {
      "lat": 41.0184937,
      "lng": 29.8376531
    },
    {
      "lat": 41.0179034,
      "lng": 29.8334283
    },
    {
      "lat": 41.0129264,
      "lng": 29.8337671
    },
    {
      "lat": 41.0116278,
      "lng": 29.8307462
    },
    {
      "lat": 41.0140887,
      "lng": 29.8260719
    },
    {
      "lat": 41.0156439,
      "lng": 29.8130322
    },
    {
      "lat": 41.0209566,
      "lng": 29.807712
    },
    {
      "lat": 41.0195399,
      "lng": 29.8061473
    },
    {
      "lat": 41.0186573,
      "lng": 29.7995008
    },
    {
      "lat": 41.0106374,
      "lng": 29.7963478
    },
    {
      "lat": 41.0150851,
      "lng": 29.7932494
    },
    {
      "lat": 41.0199091,
      "lng": 29.7947193
    },
    {
      "lat": 41.0214845,
      "lng": 29.7859057
    },
    {
      "lat": 41.0242179,
      "lng": 29.7852125
    },
    {
      "lat": 41.0260893,
      "lng": 29.7830255
    },
    {
      "lat": 41.0254276,
      "lng": 29.7804656
    },
    {
      "lat": 41.0275172,
      "lng": 29.7781912
    },
    {
      "lat": 41.0241795,
      "lng": 29.7697778
    },
    {
      "lat": 41.0239588,
      "lng": 29.7606666
    },
    {
      "lat": 41.0283821,
      "lng": 29.7539471
    },
    {
      "lat": 41.0410561,
      "lng": 29.744911
    },
    {
      "lat": 41.0396681,
      "lng": 29.7430685
    },
    {
      "lat": 41.0350209,
      "lng": 29.741997
    },
    {
      "lat": 41.0355642,
      "lng": 29.73755
    },
    {
      "lat": 41.0410491,
      "lng": 29.7378959
    },
    {
      "lat": 41.0443877,
      "lng": 29.7340442
    },
    {
      "lat": 41.0432276,
      "lng": 29.730455
    },
    {
      "lat": 41.039457,
      "lng": 29.727699
    },
    {
      "lat": 41.0371849,
      "lng": 29.7275708
    },
    {
      "lat": 41.0335107,
      "lng": 29.7226358
    },
    {
      "lat": 41.034961,
      "lng": 29.715842
    },
    {
      "lat": 41.0328338,
      "lng": 29.7159061
    },
    {
      "lat": 41.0317702,
      "lng": 29.7145601
    },
    {
      "lat": 41.0342359,
      "lng": 29.70751
    },
    {
      "lat": 41.0317702,
      "lng": 29.7044336
    },
    {
      "lat": 41.0262553,
      "lng": 29.706857
    },
    {
      "lat": 41.0184414,
      "lng": 29.7063481
    },
    {
      "lat": 41.0155172,
      "lng": 29.707672
    },
    {
      "lat": 41.0140726,
      "lng": 29.7134065
    },
    {
      "lat": 41.0106087,
      "lng": 29.7143159
    },
    {
      "lat": 41.0075148,
      "lng": 29.7196955
    },
    {
      "lat": 41.0052703,
      "lng": 29.7182134
    },
    {
      "lat": 41.0020978,
      "lng": 29.7182833
    },
    {
      "lat": 41.0013661,
      "lng": 29.7123128
    },
    {
      "lat": 41.0001161,
      "lng": 29.7126873
    },
    {
      "lat": 40.9972998,
      "lng": 29.7064504
    },
    {
      "lat": 40.9903081,
      "lng": 29.7018615
    },
    {
      "lat": 40.9887823,
      "lng": 29.6920094
    },
    {
      "lat": 40.9845285,
      "lng": 29.6910154
    },
    {
      "lat": 40.9839073,
      "lng": 29.6883792
    },
    {
      "lat": 40.9813398,
      "lng": 29.6910721
    },
    {
      "lat": 40.9796308,
      "lng": 29.6896344
    },
    {
      "lat": 40.9795984,
      "lng": 29.6860134
    },
    {
      "lat": 40.9770912,
      "lng": 29.6838077
    },
    {
      "lat": 40.9699632,
      "lng": 29.6834981
    },
    {
      "lat": 40.966022,
      "lng": 29.6791363
    },
    {
      "lat": 40.9644098,
      "lng": 29.6766905
    },
    {
      "lat": 40.9644948,
      "lng": 29.6731979
    },
    {
      "lat": 40.9647986,
      "lng": 29.6718621
    },
    {
      "lat": 40.966427,
      "lng": 29.6716958
    },
    {
      "lat": 40.9617767,
      "lng": 29.6638584
    },
    {
      "lat": 40.9633566,
      "lng": 29.6623349
    },
    {
      "lat": 40.9626679,
      "lng": 29.6601248
    },
    {
      "lat": 40.9640614,
      "lng": 29.6556294
    },
    {
      "lat": 40.9672655,
      "lng": 29.6553022
    },
    {
      "lat": 40.9694042,
      "lng": 29.6517777
    },
    {
      "lat": 40.9685617,
      "lng": 29.6494978
    },
    {
      "lat": 40.9708745,
      "lng": 29.6419716
    },
    {
      "lat": 40.9709717,
      "lng": 29.633646
    },
    {
      "lat": 40.9762167,
      "lng": 29.6210235
    },
    {
      "lat": 40.9781566,
      "lng": 29.6196556
    },
    {
      "lat": 40.9812279,
      "lng": 29.6136477
    },
    {
      "lat": 40.9799791,
      "lng": 29.6109223
    },
    {
      "lat": 40.9812588,
      "lng": 29.6069312
    },
    {
      "lat": 40.9861507,
      "lng": 29.6048713
    },
    {
      "lat": 40.9907831,
      "lng": 29.6068668
    },
    {
      "lat": 40.9924675,
      "lng": 29.6103859
    },
    {
      "lat": 41.0003707,
      "lng": 29.6112442
    },
    {
      "lat": 41.0074019,
      "lng": 29.6090915
    },
    {
      "lat": 41.0054929,
      "lng": 29.605375
    },
    {
      "lat": 41.0070053,
      "lng": 29.6034227
    },
    {
      "lat": 41.0033666,
      "lng": 29.5989275
    },
    {
      "lat": 41.0076335,
      "lng": 29.6010196
    },
    {
      "lat": 41.0104428,
      "lng": 29.6001291
    },
    {
      "lat": 41.0124748,
      "lng": 29.6018565
    },
    {
      "lat": 41.0179866,
      "lng": 29.5997223
    },
    {
      "lat": 41.0205133,
      "lng": 29.5971894
    },
    {
      "lat": 41.026565,
      "lng": 29.6002632
    },
    {
      "lat": 41.0308933,
      "lng": 29.5905612
    },
    {
      "lat": 41.0325632,
      "lng": 29.5779985
    },
    {
      "lat": 41.0350792,
      "lng": 29.5743732
    },
    {
      "lat": 41.0327495,
      "lng": 29.5735003
    },
    {
      "lat": 41.034576,
      "lng": 29.5665838
    },
    {
      "lat": 41.0392344,
      "lng": 29.5580567
    },
    {
      "lat": 41.0382356,
      "lng": 29.5567856
    },
    {
      "lat": 41.0388933,
      "lng": 29.5534896
    },
    {
      "lat": 41.0353979,
      "lng": 29.5507902
    },
    {
      "lat": 41.0370303,
      "lng": 29.5467789
    },
    {
      "lat": 41.0354441,
      "lng": 29.5444479
    },
    {
      "lat": 41.0370316,
      "lng": 29.5424802
    },
    {
      "lat": 41.0368198,
      "lng": 29.5386128
    },
    {
      "lat": 41.0354627,
      "lng": 29.5367735
    },
    {
      "lat": 41.0331447,
      "lng": 29.5373054
    },
    {
      "lat": 41.0341101,
      "lng": 29.5319957
    },
    {
      "lat": 41.0334078,
      "lng": 29.5303126
    },
    {
      "lat": 41.0319213,
      "lng": 29.530487
    },
    {
      "lat": 41.0316644,
      "lng": 29.5281986
    },
    {
      "lat": 41.0342647,
      "lng": 29.5257421
    },
    {
      "lat": 41.0362283,
      "lng": 29.5272179
    },
    {
      "lat": 41.0375592,
      "lng": 29.5248297
    },
    {
      "lat": 41.042129,
      "lng": 29.5224649
    },
    {
      "lat": 41.0415777,
      "lng": 29.5208967
    },
    {
      "lat": 41.0440465,
      "lng": 29.5175406
    },
    {
      "lat": 41.0422962,
      "lng": 29.5127049
    },
    {
      "lat": 41.0400558,
      "lng": 29.5115335
    },
    {
      "lat": 41.041655,
      "lng": 29.5086371
    },
    {
      "lat": 41.0374481,
      "lng": 29.5089191
    },
    {
      "lat": 41.0318941,
      "lng": 29.502806
    },
    {
      "lat": 41.0315471,
      "lng": 29.5017893
    },
    {
      "lat": 41.035782,
      "lng": 29.4974868
    },
    {
      "lat": 41.0299788,
      "lng": 29.4836391
    },
    {
      "lat": 41.023778,
      "lng": 29.4836391
    },
    {
      "lat": 41.0204177,
      "lng": 29.4813312
    },
    {
      "lat": 41.0180349,
      "lng": 29.4759055
    },
    {
      "lat": 41.0163852,
      "lng": 29.4758245
    },
    {
      "lat": 41.0137883,
      "lng": 29.4710467
    },
    {
      "lat": 41.009022,
      "lng": 29.4661879
    },
    {
      "lat": 41.002422,
      "lng": 29.453393
    },
    {
      "lat": 40.9989995,
      "lng": 29.4495465
    },
    {
      "lat": 40.9964325,
      "lng": 29.4414484
    },
    {
      "lat": 40.999774,
      "lng": 29.4398181
    },
    {
      "lat": 41.0025853,
      "lng": 29.434441
    },
    {
      "lat": 41.0094297,
      "lng": 29.4381013
    },
    {
      "lat": 41.0101386,
      "lng": 29.4357691
    },
    {
      "lat": 41.0086965,
      "lng": 29.4335988
    },
    {
      "lat": 41.0120207,
      "lng": 29.4347973
    },
    {
      "lat": 41.0144404,
      "lng": 29.4330481
    },
    {
      "lat": 41.0153692,
      "lng": 29.4283189
    },
    {
      "lat": 41.020306,
      "lng": 29.4306835
    },
    {
      "lat": 41.0234342,
      "lng": 29.4197998
    },
    {
      "lat": 41.026611,
      "lng": 29.4137748
    },
    {
      "lat": 41.0266843,
      "lng": 29.4107624
    },
    {
      "lat": 41.0238741,
      "lng": 29.404705
    },
    {
      "lat": 41.0243872,
      "lng": 29.3994251
    },
    {
      "lat": 41.0292562,
      "lng": 29.3845629
    },
    {
      "lat": 41.0351938,
      "lng": 29.3763353
    },
    {
      "lat": 41.0433053,
      "lng": 29.3749748
    },
    {
      "lat": 41.046188,
      "lng": 29.3766268
    },
    {
      "lat": 41.0492661,
      "lng": 29.3765297
    },
    {
      "lat": 41.0570582,
      "lng": 29.370116
    },
    {
      "lat": 41.0576933,
      "lng": 29.3743594
    },
    {
      "lat": 41.0615768,
      "lng": 29.3800604
    },
    {
      "lat": 41.0690872,
      "lng": 29.3850755
    },
    {
      "lat": 41.0710778,
      "lng": 29.3899602
    },
    {
      "lat": 41.0719736,
      "lng": 29.3903563
    },
    {
      "lat": 41.0735411,
      "lng": 29.3878479
    },
    {
      "lat": 41.0774225,
      "lng": 29.3944819
    },
    {
      "lat": 41.0813926,
      "lng": 29.3944793
    },
    {
      "lat": 41.0824481,
      "lng": 29.3996307
    },
    {
      "lat": 41.085906,
      "lng": 29.3994327
    },
    {
      "lat": 41.0869259,
      "lng": 29.3934588
    },
    {
      "lat": 41.0896374,
      "lng": 29.3901583
    },
    {
      "lat": 41.0931696,
      "lng": 29.3934588
    },
    {
      "lat": 41.0942641,
      "lng": 29.4003898
    },
    {
      "lat": 41.0985253,
      "lng": 29.4019873
    },
    {
      "lat": 41.0999943,
      "lng": 29.4013733
    },
    {
      "lat": 41.1029344,
      "lng": 29.3915946
    },
    {
      "lat": 41.1061814,
      "lng": 29.3891866
    },
    {
      "lat": 41.1089508,
      "lng": 29.3824694
    },
    {
      "lat": 41.1210614,
      "lng": 29.3801036
    },
    {
      "lat": 41.122939,
      "lng": 29.3783081
    },
    {
      "lat": 41.125835,
      "lng": 29.3728161
    },
    {
      "lat": 41.1226844,
      "lng": 29.3669016
    },
    {
      "lat": 41.1253735,
      "lng": 29.3617475
    },
    {
      "lat": 41.1253552,
      "lng": 29.3591084
    },
    {
      "lat": 41.1343311,
      "lng": 29.3654018
    },
    {
      "lat": 41.1408218,
      "lng": 29.3640499
    },
    {
      "lat": 41.1432557,
      "lng": 29.3571426
    },
    {
      "lat": 41.1427944,
      "lng": 29.3537418
    },
    {
      "lat": 41.1469619,
      "lng": 29.3566146
    },
    {
      "lat": 41.1497455,
      "lng": 29.3568258
    },
    {
      "lat": 41.1534673,
      "lng": 29.3507846
    },
    {
      "lat": 41.1517337,
      "lng": 29.3454193
    },
    {
      "lat": 41.1541671,
      "lng": 29.3462853
    },
    {
      "lat": 41.155853,
      "lng": 29.3435604
    },
    {
      "lat": 41.1585248,
      "lng": 29.3434548
    },
    {
      "lat": 41.1613715,
      "lng": 29.3407933
    },
    {
      "lat": 41.1593677,
      "lng": 29.3388077
    },
    {
      "lat": 41.1578409,
      "lng": 29.3292811
    },
    {
      "lat": 41.1612124,
      "lng": 29.3297458
    },
    {
      "lat": 41.1636455,
      "lng": 29.3281827
    },
    {
      "lat": 41.1642021,
      "lng": 29.326007
    },
    {
      "lat": 41.1674779,
      "lng": 29.3268519
    },
    {
      "lat": 41.1694178,
      "lng": 29.3260493
    },
    {
      "lat": 41.1681457,
      "lng": 29.3240214
    },
    {
      "lat": 41.1729318,
      "lng": 29.3227118
    },
    {
      "lat": 41.1800069,
      "lng": 29.3242115
    },
    {
      "lat": 41.183425,
      "lng": 29.3210642
    },
    {
      "lat": 41.1894816,
      "lng": 29.3233032
    },
    {
      "lat": 41.19034,
      "lng": 29.321888
    },
    {
      "lat": 41.1954105,
      "lng": 29.3233455
    },
    {
      "lat": 41.2036116,
      "lng": 29.3324496
    },
    {
      "lat": 41.2048512,
      "lng": 29.3316469
    },
    {
      "lat": 41.2058842,
      "lng": 29.3328298
    },
    {
      "lat": 41.2112078,
      "lng": 29.3297247
    },
    {
      "lat": 41.21437,
      "lng": 29.3322806
    },
    {
      "lat": 41.2166263,
      "lng": 29.3324799
    },
    {
      "lat": 41.2146087,
      "lng": 29.3364711
    },
    {
      "lat": 41.214571,
      "lng": 29.34566
    },
    {
      "lat": 41.2129156,
      "lng": 29.346634
    },
    {
      "lat": 41.21275,
      "lng": 29.353074
    },
    {
      "lat": 41.2107767,
      "lng": 29.357277
    },
    {
      "lat": 41.211147,
      "lng": 29.368653
    },
    {
      "lat": 41.2129471,
      "lng": 29.3748971
    },
    {
      "lat": 41.211458,
      "lng": 29.3785821
    },
    {
      "lat": 41.214952,
      "lng": 29.389526
    },
    {
      "lat": 41.213402,
      "lng": 29.389979
    },
    {
      "lat": 41.2121954,
      "lng": 29.3924028
    },
    {
      "lat": 41.20929,
      "lng": 29.408695
    },
    {
      "lat": 41.1997609,
      "lng": 29.4406337
    },
    {
      "lat": 41.198047,
      "lng": 29.454843
    },
    {
      "lat": 41.184909,
      "lng": 29.50464
    },
    {
      "lat": 41.183836,
      "lng": 29.51853
    },
    {
      "lat": 41.173591,
      "lng": 29.564
    },
    {
      "lat": 41.1707327,
      "lng": 29.5910158
    },
    {
      "lat": 41.1712486,
      "lng": 29.5970588
    },
    {
      "lat": 41.1752737,
      "lng": 29.6036279
    },
    {
      "lat": 41.1778726,
      "lng": 29.6017797
    },
    {
      "lat": 41.1761715,
      "lng": 29.6038906
    },
    {
      "lat": 41.1780773,
      "lng": 29.6091688
    },
    {
      "lat": 41.1800105,
      "lng": 29.6088958
    },
    {
      "lat": 41.1810738,
      "lng": 29.6062951
    },
    {
      "lat": 41.1786711,
      "lng": 29.5997669
    },
    {
      "lat": 41.1821487,
      "lng": 29.6073666
    },
    {
      "lat": 41.1797365,
      "lng": 29.6101296
    },
    {
      "lat": 41.1809653,
      "lng": 29.614099
    },
    {
      "lat": 41.1785414,
      "lng": 29.6143386
    },
    {
      "lat": 41.1792517,
      "lng": 29.6166529
    },
    {
      "lat": 41.1775718,
      "lng": 29.6182182
    },
    {
      "lat": 41.1794772,
      "lng": 29.6199632
    },
    {
      "lat": 41.1786936,
      "lng": 29.6227717
    },
    {
      "lat": 41.179945,
      "lng": 29.6234907
    },
    {
      "lat": 41.1779946,
      "lng": 29.6255203
    },
    {
      "lat": 41.1771209,
      "lng": 29.6242172
    },
    {
      "lat": 41.1753131,
      "lng": 29.6248821
    },
    {
      "lat": 41.1742966,
      "lng": 29.6332644
    },
    {
      "lat": 41.1728365,
      "lng": 29.6325754
    },
    {
      "lat": 41.1711791,
      "lng": 29.6346649
    },
    {
      "lat": 41.1695551,
      "lng": 29.6418072
    },
    {
      "lat": 41.1702549,
      "lng": 29.6443357
    },
    {
      "lat": 41.1716509,
      "lng": 29.6439639
    },
    {
      "lat": 41.1720272,
      "lng": 29.6449479
    },
    {
      "lat": 41.1710938,
      "lng": 29.6461223
    },
    {
      "lat": 41.170205,
      "lng": 29.6447769
    },
    {
      "lat": 41.1683383,
      "lng": 29.6475748
    },
    {
      "lat": 41.1650923,
      "lng": 29.6600519
    },
    {
      "lat": 41.1651008,
      "lng": 29.6654432
    },
    {
      "lat": 41.1667056,
      "lng": 29.6662682
    },
    {
      "lat": 41.166599,
      "lng": 29.668351
    },
    {
      "lat": 41.163684,
      "lng": 29.672308
    },
    {
      "lat": 41.16186,
      "lng": 29.679027
    },
    {
      "lat": 41.163761,
      "lng": 29.685558
    },
    {
      "lat": 41.162632,
      "lng": 29.689928
    },
    {
      "lat": 41.163882,
      "lng": 29.691338
    },
    {
      "lat": 41.162592,
      "lng": 29.691625
    },
    {
      "lat": 41.163939,
      "lng": 29.694397
    },
    {
      "lat": 41.1627229,
      "lng": 29.6970684
    },
    {
      "lat": 41.163996,
      "lng": 29.697456
    },
    {
      "lat": 41.163861,
      "lng": 29.703225
    },
    {
      "lat": 41.161304,
      "lng": 29.702781
    },
    {
      "lat": 41.1596767,
      "lng": 29.7061267
    },
    {
      "lat": 41.15749,
      "lng": 29.717568
    },
    {
      "lat": 41.157586,
      "lng": 29.7242584
    },
    {
      "lat": 41.1553814,
      "lng": 29.7307628
    }
  ],
  "Silivri": [
    {
      "lat": 41.073332,
      "lng": 28.184875
    },
    {
      "lat": 41.0728861,
      "lng": 28.1680341
    },
    {
      "lat": 41.0696276,
      "lng": 28.1557769
    },
    {
      "lat": 41.0690315,
      "lng": 28.1429747
    },
    {
      "lat": 41.0650995,
      "lng": 28.12814
    },
    {
      "lat": 41.05965,
      "lng": 28.1228512
    },
    {
      "lat": 41.0614265,
      "lng": 28.11727
    },
    {
      "lat": 41.061206,
      "lng": 28.113769
    },
    {
      "lat": 41.056452,
      "lng": 28.073668
    },
    {
      "lat": 41.0531451,
      "lng": 28.0646209
    },
    {
      "lat": 41.0427353,
      "lng": 28.0449956
    },
    {
      "lat": 41.0410772,
      "lng": 28.0378991
    },
    {
      "lat": 41.0411826,
      "lng": 28.0305553
    },
    {
      "lat": 41.0352017,
      "lng": 28.0169493
    },
    {
      "lat": 41.0342521,
      "lng": 28.0134334
    },
    {
      "lat": 41.0352477,
      "lng": 28.0133454
    },
    {
      "lat": 41.0320583,
      "lng": 28.0075828
    },
    {
      "lat": 41.0335015,
      "lng": 28.0057192
    },
    {
      "lat": 41.0369529,
      "lng": 28.0063487
    },
    {
      "lat": 41.0401329,
      "lng": 28.0048617
    },
    {
      "lat": 41.0381139,
      "lng": 27.9953149
    },
    {
      "lat": 41.042841,
      "lng": 27.9922982
    },
    {
      "lat": 41.0440022,
      "lng": 27.9859367
    },
    {
      "lat": 41.0401277,
      "lng": 27.9816423
    },
    {
      "lat": 41.0436561,
      "lng": 27.9803968
    },
    {
      "lat": 41.0438713,
      "lng": 27.9765689
    },
    {
      "lat": 41.0420891,
      "lng": 27.9768929
    },
    {
      "lat": 41.0425888,
      "lng": 27.9742494
    },
    {
      "lat": 41.048413,
      "lng": 27.9773853
    },
    {
      "lat": 41.0492227,
      "lng": 27.9790307
    },
    {
      "lat": 41.0522824,
      "lng": 27.9785725
    },
    {
      "lat": 41.0522032,
      "lng": 27.9771603
    },
    {
      "lat": 41.0582346,
      "lng": 27.9787474
    },
    {
      "lat": 41.0656144,
      "lng": 27.9753475
    },
    {
      "lat": 41.0677771,
      "lng": 27.9801792
    },
    {
      "lat": 41.0716475,
      "lng": 27.9839896
    },
    {
      "lat": 41.072249,
      "lng": 27.981076
    },
    {
      "lat": 41.0749683,
      "lng": 27.9821277
    },
    {
      "lat": 41.0758541,
      "lng": 27.9812572
    },
    {
      "lat": 41.0752964,
      "lng": 27.975338
    },
    {
      "lat": 41.0801194,
      "lng": 27.9750333
    },
    {
      "lat": 41.0819894,
      "lng": 27.9785587
    },
    {
      "lat": 41.0835969,
      "lng": 27.9789505
    },
    {
      "lat": 41.0876647,
      "lng": 27.974511
    },
    {
      "lat": 41.0978662,
      "lng": 27.9782541
    },
    {
      "lat": 41.0990141,
      "lng": 27.9776012
    },
    {
      "lat": 41.0990141,
      "lng": 27.9736908
    },
    {
      "lat": 41.1004234,
      "lng": 27.9713956
    },
    {
      "lat": 41.1072133,
      "lng": 27.975816
    },
    {
      "lat": 41.1089427,
      "lng": 27.9728408
    },
    {
      "lat": 41.1108641,
      "lng": 27.9768361
    },
    {
      "lat": 41.1121513,
      "lng": 27.972453
    },
    {
      "lat": 41.1177466,
      "lng": 27.9756614
    },
    {
      "lat": 41.1239875,
      "lng": 27.9757271
    },
    {
      "lat": 41.1244783,
      "lng": 27.9721333
    },
    {
      "lat": 41.1443902,
      "lng": 27.979104
    },
    {
      "lat": 41.1514315,
      "lng": 27.9764687
    },
    {
      "lat": 41.155784,
      "lng": 27.9774888
    },
    {
      "lat": 41.1602001,
      "lng": 27.980039
    },
    {
      "lat": 41.1626961,
      "lng": 27.9830993
    },
    {
      "lat": 41.16293,
      "lng": 28.011457
    },
    {
      "lat": 41.1662433,
      "lng": 28.0111227
    },
    {
      "lat": 41.1668514,
      "lng": 28.0141868
    },
    {
      "lat": 41.1758645,
      "lng": 28.0209129
    },
    {
      "lat": 41.1800214,
      "lng": 28.0223662
    },
    {
      "lat": 41.1843285,
      "lng": 28.0188857
    },
    {
      "lat": 41.1871127,
      "lng": 28.0191903
    },
    {
      "lat": 41.1972519,
      "lng": 28.0151751
    },
    {
      "lat": 41.2005095,
      "lng": 28.0160101
    },
    {
      "lat": 41.2052811,
      "lng": 28.0111356
    },
    {
      "lat": 41.213167,
      "lng": 28.0070109
    },
    {
      "lat": 41.2222561,
      "lng": 27.9984993
    },
    {
      "lat": 41.2304,
      "lng": 27.9974718
    },
    {
      "lat": 41.240615,
      "lng": 28.0003812
    },
    {
      "lat": 41.2522807,
      "lng": 28.0155317
    },
    {
      "lat": 41.253457,
      "lng": 28.0234011
    },
    {
      "lat": 41.2561208,
      "lng": 28.0301426
    },
    {
      "lat": 41.2653249,
      "lng": 28.0458562
    },
    {
      "lat": 41.2680061,
      "lng": 28.0578519
    },
    {
      "lat": 41.2720031,
      "lng": 28.0589012
    },
    {
      "lat": 41.277723,
      "lng": 28.063118
    },
    {
      "lat": 41.2790025,
      "lng": 28.0675243
    },
    {
      "lat": 41.2825662,
      "lng": 28.0718148
    },
    {
      "lat": 41.2849863,
      "lng": 28.0721357
    },
    {
      "lat": 41.2879246,
      "lng": 28.0767309
    },
    {
      "lat": 41.2903821,
      "lng": 28.0754173
    },
    {
      "lat": 41.2948375,
      "lng": 28.0758984
    },
    {
      "lat": 41.2968555,
      "lng": 28.0802787
    },
    {
      "lat": 41.2990222,
      "lng": 28.0815033
    },
    {
      "lat": 41.2976346,
      "lng": 28.0864448
    },
    {
      "lat": 41.2957178,
      "lng": 28.0886146
    },
    {
      "lat": 41.2971476,
      "lng": 28.0935227
    },
    {
      "lat": 41.2982549,
      "lng": 28.092881
    },
    {
      "lat": 41.2995968,
      "lng": 28.0943794
    },
    {
      "lat": 41.2970725,
      "lng": 28.1032574
    },
    {
      "lat": 41.2989037,
      "lng": 28.10613
    },
    {
      "lat": 41.2980208,
      "lng": 28.1086108
    },
    {
      "lat": 41.2967128,
      "lng": 28.1083932
    },
    {
      "lat": 41.2983151,
      "lng": 28.1159229
    },
    {
      "lat": 41.301683,
      "lng": 28.1178815
    },
    {
      "lat": 41.3140741,
      "lng": 28.1325491
    },
    {
      "lat": 41.3177681,
      "lng": 28.134116
    },
    {
      "lat": 41.3183238,
      "lng": 28.1388166
    },
    {
      "lat": 41.3204159,
      "lng": 28.1376415
    },
    {
      "lat": 41.3204812,
      "lng": 28.1338984
    },
    {
      "lat": 41.3238153,
      "lng": 28.1302859
    },
    {
      "lat": 41.3335878,
      "lng": 28.1273698
    },
    {
      "lat": 41.3359408,
      "lng": 28.125063
    },
    {
      "lat": 41.3478972,
      "lng": 28.1352265
    },
    {
      "lat": 41.3504491,
      "lng": 28.1343771
    },
    {
      "lat": 41.3543044,
      "lng": 28.1355523
    },
    {
      "lat": 41.3561013,
      "lng": 28.1338113
    },
    {
      "lat": 41.3634843,
      "lng": 28.1318092
    },
    {
      "lat": 41.3606749,
      "lng": 28.1350735
    },
    {
      "lat": 41.3582248,
      "lng": 28.1423856
    },
    {
      "lat": 41.3583228,
      "lng": 28.1597953
    },
    {
      "lat": 41.3451232,
      "lng": 28.204364
    },
    {
      "lat": 41.3413654,
      "lng": 28.2082377
    },
    {
      "lat": 41.3355486,
      "lng": 28.2111973
    },
    {
      "lat": 41.3372153,
      "lng": 28.2128077
    },
    {
      "lat": 41.3407772,
      "lng": 28.2132865
    },
    {
      "lat": 41.3457767,
      "lng": 28.2186399
    },
    {
      "lat": 41.3422804,
      "lng": 28.22778
    },
    {
      "lat": 41.342019,
      "lng": 28.2331335
    },
    {
      "lat": 41.345352,
      "lng": 28.2417948
    },
    {
      "lat": 41.3440449,
      "lng": 28.2480623
    },
    {
      "lat": 41.3456134,
      "lng": 28.250195
    },
    {
      "lat": 41.3471491,
      "lng": 28.2635134
    },
    {
      "lat": 41.3545658,
      "lng": 28.2680834
    },
    {
      "lat": 41.3551212,
      "lng": 28.2726534
    },
    {
      "lat": 41.3538143,
      "lng": 28.2728275
    },
    {
      "lat": 41.3463649,
      "lng": 28.2814018
    },
    {
      "lat": 41.3416595,
      "lng": 28.2797044
    },
    {
      "lat": 41.3396335,
      "lng": 28.276353
    },
    {
      "lat": 41.3351238,
      "lng": 28.2746556
    },
    {
      "lat": 41.3340453,
      "lng": 28.2758307
    },
    {
      "lat": 41.3333917,
      "lng": 28.2737851
    },
    {
      "lat": 41.3244814,
      "lng": 28.2654442
    },
    {
      "lat": 41.3180226,
      "lng": 28.267341
    },
    {
      "lat": 41.3109419,
      "lng": 28.2779519
    },
    {
      "lat": 41.3117239,
      "lng": 28.2817742
    },
    {
      "lat": 41.3046532,
      "lng": 28.2894043
    },
    {
      "lat": 41.308468,
      "lng": 28.2996625
    },
    {
      "lat": 41.3080913,
      "lng": 28.3048436
    },
    {
      "lat": 41.3102883,
      "lng": 28.3102476
    },
    {
      "lat": 41.3074635,
      "lng": 28.3234353
    },
    {
      "lat": 41.3045132,
      "lng": 28.3182978
    },
    {
      "lat": 41.2907847,
      "lng": 28.3131167
    },
    {
      "lat": 41.2892778,
      "lng": 28.3096905
    },
    {
      "lat": 41.2863475,
      "lng": 28.3095234
    },
    {
      "lat": 41.2850078,
      "lng": 28.3070721
    },
    {
      "lat": 41.2823495,
      "lng": 28.305735
    },
    {
      "lat": 41.2797747,
      "lng": 28.3003868
    },
    {
      "lat": 41.2752248,
      "lng": 28.2951941
    },
    {
      "lat": 41.2750436,
      "lng": 28.3026709
    },
    {
      "lat": 41.2687838,
      "lng": 28.3022531
    },
    {
      "lat": 41.2673392,
      "lng": 28.3056793
    },
    {
      "lat": 41.2589218,
      "lng": 28.3076292
    },
    {
      "lat": 41.2576864,
      "lng": 28.3111947
    },
    {
      "lat": 41.2506919,
      "lng": 28.3181585
    },
    {
      "lat": 41.2443879,
      "lng": 28.3169051
    },
    {
      "lat": 41.242419,
      "lng": 28.3237296
    },
    {
      "lat": 41.2387326,
      "lng": 28.3289665
    },
    {
      "lat": 41.2402407,
      "lng": 28.3321977
    },
    {
      "lat": 41.2389839,
      "lng": 28.3347047
    },
    {
      "lat": 41.2409319,
      "lng": 28.339663
    },
    {
      "lat": 41.2409319,
      "lng": 28.3440641
    },
    {
      "lat": 41.2389839,
      "lng": 28.3441198
    },
    {
      "lat": 41.2378109,
      "lng": 28.3472954
    },
    {
      "lat": 41.2343965,
      "lng": 28.346404
    },
    {
      "lat": 41.2213656,
      "lng": 28.3522536
    },
    {
      "lat": 41.2187721,
      "lng": 28.3575041
    },
    {
      "lat": 41.2160662,
      "lng": 28.3587419
    },
    {
      "lat": 41.2141593,
      "lng": 28.361643
    },
    {
      "lat": 41.2123327,
      "lng": 28.3662989
    },
    {
      "lat": 41.2082396,
      "lng": 28.3677318
    },
    {
      "lat": 41.2077786,
      "lng": 28.3686551
    },
    {
      "lat": 41.2093456,
      "lng": 28.3699439
    },
    {
      "lat": 41.2085646,
      "lng": 28.3743191
    },
    {
      "lat": 41.205503,
      "lng": 28.3738138
    },
    {
      "lat": 41.2055198,
      "lng": 28.3752582
    },
    {
      "lat": 41.2023594,
      "lng": 28.3764879
    },
    {
      "lat": 41.2013953,
      "lng": 28.3784378
    },
    {
      "lat": 41.1968891,
      "lng": 28.3733124
    },
    {
      "lat": 41.1958201,
      "lng": 28.373006
    },
    {
      "lat": 41.195338,
      "lng": 28.3748166
    },
    {
      "lat": 41.1939966,
      "lng": 28.3735352
    },
    {
      "lat": 41.1938079,
      "lng": 28.3695797
    },
    {
      "lat": 41.192152,
      "lng": 28.3674349
    },
    {
      "lat": 41.1887563,
      "lng": 28.3683328
    },
    {
      "lat": 41.1885675,
      "lng": 28.3714182
    },
    {
      "lat": 41.1864502,
      "lng": 28.3742038
    },
    {
      "lat": 41.1843958,
      "lng": 28.3744266
    },
    {
      "lat": 41.1836411,
      "lng": 28.3720589
    },
    {
      "lat": 41.1823623,
      "lng": 28.3724489
    },
    {
      "lat": 41.1770371,
      "lng": 28.3691619
    },
    {
      "lat": 41.173284,
      "lng": 28.3652621
    },
    {
      "lat": 41.1717743,
      "lng": 28.3697469
    },
    {
      "lat": 41.1620235,
      "lng": 28.3708054
    },
    {
      "lat": 41.1618138,
      "lng": 28.3763208
    },
    {
      "lat": 41.1631979,
      "lng": 28.3779364
    },
    {
      "lat": 41.161667,
      "lng": 28.3790506
    },
    {
      "lat": 41.1600103,
      "lng": 28.3838417
    },
    {
      "lat": 41.1542848,
      "lng": 28.3812512
    },
    {
      "lat": 41.1485797,
      "lng": 28.3850952
    },
    {
      "lat": 41.1438182,
      "lng": 28.3818083
    },
    {
      "lat": 41.1368535,
      "lng": 28.3859866
    },
    {
      "lat": 41.1292796,
      "lng": 28.3885772
    },
    {
      "lat": 41.1281256,
      "lng": 28.3803041
    },
    {
      "lat": 41.1239501,
      "lng": 28.3871565
    },
    {
      "lat": 41.1122824,
      "lng": 28.3875465
    },
    {
      "lat": 41.1067206,
      "lng": 28.3900535
    },
    {
      "lat": 41.0983666,
      "lng": 28.3912792
    },
    {
      "lat": 41.0942101,
      "lng": 28.3954575
    },
    {
      "lat": 41.0866943,
      "lng": 28.3906942
    },
    {
      "lat": 41.0806264,
      "lng": 28.3897193
    },
    {
      "lat": 41.0779388,
      "lng": 28.393229
    },
    {
      "lat": 41.075671,
      "lng": 28.3940926
    },
    {
      "lat": 41.074705,
      "lng": 28.3926998
    },
    {
      "lat": 41.073844,
      "lng": 28.3935912
    },
    {
      "lat": 41.0706731,
      "lng": 28.3917527
    },
    {
      "lat": 41.0660529,
      "lng": 28.3922262
    },
    {
      "lat": 41.0656538,
      "lng": 28.3938976
    },
    {
      "lat": 41.0601091,
      "lng": 28.3935076
    },
    {
      "lat": 41.0591219,
      "lng": 28.3923655
    },
    {
      "lat": 41.0563074,
      "lng": 28.3933962
    },
    {
      "lat": 41.0480917,
      "lng": 28.3909885
    },
    {
      "lat": 41.053028,
      "lng": 28.372053
    },
    {
      "lat": 41.051954,
      "lng": 28.365249
    },
    {
      "lat": 41.053815,
      "lng": 28.359861
    },
    {
      "lat": 41.054159,
      "lng": 28.352407
    },
    {
      "lat": 41.056221,
      "lng": 28.351771
    },
    {
      "lat": 41.058276,
      "lng": 28.34062
    },
    {
      "lat": 41.056803,
      "lng": 28.334825
    },
    {
      "lat": 41.057566,
      "lng": 28.313134
    },
    {
      "lat": 41.059953,
      "lng": 28.306398
    },
    {
      "lat": 41.063288,
      "lng": 28.283739
    },
    {
      "lat": 41.062523,
      "lng": 28.259981
    },
    {
      "lat": 41.065025,
      "lng": 28.254262
    },
    {
      "lat": 41.068406,
      "lng": 28.250256
    },
    {
      "lat": 41.0713,
      "lng": 28.2412517
    },
    {
      "lat": 41.0701096,
      "lng": 28.240387
    },
    {
      "lat": 41.0722948,
      "lng": 28.2387546
    },
    {
      "lat": 41.0709016,
      "lng": 28.2402434
    },
    {
      "lat": 41.0710891,
      "lng": 28.2423686
    },
    {
      "lat": 41.0724986,
      "lng": 28.2429794
    },
    {
      "lat": 41.0721091,
      "lng": 28.2406328
    },
    {
      "lat": 41.0725633,
      "lng": 28.2429551
    },
    {
      "lat": 41.074048,
      "lng": 28.2426347
    },
    {
      "lat": 41.0734851,
      "lng": 28.2399412
    },
    {
      "lat": 41.0748287,
      "lng": 28.2424136
    },
    {
      "lat": 41.0774505,
      "lng": 28.236213
    },
    {
      "lat": 41.0771591,
      "lng": 28.219812
    },
    {
      "lat": 41.0712476,
      "lng": 28.2137937
    },
    {
      "lat": 41.0704116,
      "lng": 28.2114892
    },
    {
      "lat": 41.073055,
      "lng": 28.186906
    }
  ],
  "Büyükçekmece": [
    {
      "lat": 41.0155488,
      "lng": 28.5917637
    },
    {
      "lat": 41.017542,
      "lng": 28.583256
    },
    {
      "lat": 41.0179827,
      "lng": 28.5777755
    },
    {
      "lat": 41.016798,
      "lng": 28.577561
    },
    {
      "lat": 41.0180364,
      "lng": 28.5776388
    },
    {
      "lat": 41.0183081,
      "lng": 28.5748251
    },
    {
      "lat": 41.0167036,
      "lng": 28.5749807
    },
    {
      "lat": 41.0158156,
      "lng": 28.5788989
    },
    {
      "lat": 41.0165403,
      "lng": 28.5744757
    },
    {
      "lat": 41.0183082,
      "lng": 28.5726832
    },
    {
      "lat": 41.018058,
      "lng": 28.5670983
    },
    {
      "lat": 41.016563,
      "lng": 28.5651293
    },
    {
      "lat": 41.0154685,
      "lng": 28.565448
    },
    {
      "lat": 41.0169033,
      "lng": 28.5642469
    },
    {
      "lat": 41.016501,
      "lng": 28.563166
    },
    {
      "lat": 41.015366,
      "lng": 28.5642662
    },
    {
      "lat": 41.0153215,
      "lng": 28.5631064
    },
    {
      "lat": 41.0137166,
      "lng": 28.5629224
    },
    {
      "lat": 41.0148169,
      "lng": 28.5661703
    },
    {
      "lat": 41.0071836,
      "lng": 28.5519892
    },
    {
      "lat": 41.0034005,
      "lng": 28.551111
    },
    {
      "lat": 40.999487,
      "lng": 28.5469891
    },
    {
      "lat": 40.9860872,
      "lng": 28.5441673
    },
    {
      "lat": 40.9845932,
      "lng": 28.5411708
    },
    {
      "lat": 40.9894848,
      "lng": 28.5337625
    },
    {
      "lat": 40.9967456,
      "lng": 28.5174461
    },
    {
      "lat": 40.9971027,
      "lng": 28.5119467
    },
    {
      "lat": 40.9975148,
      "lng": 28.5110884
    },
    {
      "lat": 40.9976975,
      "lng": 28.512988
    },
    {
      "lat": 40.9980505,
      "lng": 28.5100268
    },
    {
      "lat": 41.0005359,
      "lng": 28.5090371
    },
    {
      "lat": 40.9995582,
      "lng": 28.5091476
    },
    {
      "lat": 41.0000752,
      "lng": 28.508028
    },
    {
      "lat": 40.9985983,
      "lng": 28.5091229
    },
    {
      "lat": 40.9997776,
      "lng": 28.5075581
    },
    {
      "lat": 40.9969375,
      "lng": 28.5101008
    },
    {
      "lat": 40.9993266,
      "lng": 28.5074943
    },
    {
      "lat": 41.0009056,
      "lng": 28.5091465
    },
    {
      "lat": 41.0031716,
      "lng": 28.5070881
    },
    {
      "lat": 41.0129886,
      "lng": 28.4825701
    },
    {
      "lat": 41.0162266,
      "lng": 28.4802701
    },
    {
      "lat": 41.0246338,
      "lng": 28.46577
    },
    {
      "lat": 41.0386136,
      "lng": 28.4292414
    },
    {
      "lat": 41.047846,
      "lng": 28.397379
    },
    {
      "lat": 41.0480917,
      "lng": 28.3909885
    },
    {
      "lat": 41.0563074,
      "lng": 28.3933962
    },
    {
      "lat": 41.0591219,
      "lng": 28.3923655
    },
    {
      "lat": 41.0601091,
      "lng": 28.3935076
    },
    {
      "lat": 41.0656538,
      "lng": 28.3938976
    },
    {
      "lat": 41.0660529,
      "lng": 28.3922262
    },
    {
      "lat": 41.0706731,
      "lng": 28.3917527
    },
    {
      "lat": 41.073844,
      "lng": 28.3935912
    },
    {
      "lat": 41.074705,
      "lng": 28.3926998
    },
    {
      "lat": 41.075671,
      "lng": 28.3940926
    },
    {
      "lat": 41.0779388,
      "lng": 28.393229
    },
    {
      "lat": 41.0838809,
      "lng": 28.3973238
    },
    {
      "lat": 41.08323,
      "lng": 28.3988001
    },
    {
      "lat": 41.0852666,
      "lng": 28.4016971
    },
    {
      "lat": 41.0822453,
      "lng": 28.4116974
    },
    {
      "lat": 41.0807089,
      "lng": 28.4145245
    },
    {
      "lat": 41.0780327,
      "lng": 28.4157737
    },
    {
      "lat": 41.0752076,
      "lng": 28.4221512
    },
    {
      "lat": 41.0764467,
      "lng": 28.4292387
    },
    {
      "lat": 41.0786671,
      "lng": 28.4327628
    },
    {
      "lat": 41.0759313,
      "lng": 28.4440713
    },
    {
      "lat": 41.0681593,
      "lng": 28.4566948
    },
    {
      "lat": 41.0677628,
      "lng": 28.4718955
    },
    {
      "lat": 41.0583487,
      "lng": 28.4807938
    },
    {
      "lat": 41.0571457,
      "lng": 28.4805038
    },
    {
      "lat": 41.0591519,
      "lng": 28.4987429
    },
    {
      "lat": 41.0614819,
      "lng": 28.5035343
    },
    {
      "lat": 41.0649113,
      "lng": 28.5048884
    },
    {
      "lat": 41.0664819,
      "lng": 28.5073188
    },
    {
      "lat": 41.0685761,
      "lng": 28.5149573
    },
    {
      "lat": 41.0712461,
      "lng": 28.5156864
    },
    {
      "lat": 41.0715078,
      "lng": 28.5177697
    },
    {
      "lat": 41.0698326,
      "lng": 28.5208251
    },
    {
      "lat": 41.0727642,
      "lng": 28.5251651
    },
    {
      "lat": 41.0855363,
      "lng": 28.5157559
    },
    {
      "lat": 41.1023072,
      "lng": 28.5083316
    },
    {
      "lat": 41.1077375,
      "lng": 28.5228753
    },
    {
      "lat": 41.1015737,
      "lng": 28.5374628
    },
    {
      "lat": 41.093082,
      "lng": 28.5465481
    },
    {
      "lat": 41.093384,
      "lng": 28.5535132
    },
    {
      "lat": 41.1040858,
      "lng": 28.5593318
    },
    {
      "lat": 41.1155572,
      "lng": 28.5624499
    },
    {
      "lat": 41.1142384,
      "lng": 28.5668395
    },
    {
      "lat": 41.1175049,
      "lng": 28.5691824
    },
    {
      "lat": 41.1174237,
      "lng": 28.571256
    },
    {
      "lat": 41.1270345,
      "lng": 28.5806546
    },
    {
      "lat": 41.127922,
      "lng": 28.5843912
    },
    {
      "lat": 41.1266542,
      "lng": 28.5868149
    },
    {
      "lat": 41.1278459,
      "lng": 28.587993
    },
    {
      "lat": 41.126071,
      "lng": 28.590787
    },
    {
      "lat": 41.1290884,
      "lng": 28.5925375
    },
    {
      "lat": 41.1266795,
      "lng": 28.5949275
    },
    {
      "lat": 41.1226984,
      "lng": 28.5955335
    },
    {
      "lat": 41.1198116,
      "lng": 28.5976596
    },
    {
      "lat": 41.1199577,
      "lng": 28.6012144
    },
    {
      "lat": 41.1183184,
      "lng": 28.6041443
    },
    {
      "lat": 41.1139199,
      "lng": 28.6034118
    },
    {
      "lat": 41.1121831,
      "lng": 28.6046399
    },
    {
      "lat": 41.111128,
      "lng": 28.6083239
    },
    {
      "lat": 41.1156566,
      "lng": 28.6095088
    },
    {
      "lat": 41.1176854,
      "lng": 28.6112754
    },
    {
      "lat": 41.1183509,
      "lng": 28.614507
    },
    {
      "lat": 41.1101931,
      "lng": 28.6192831
    },
    {
      "lat": 41.1075617,
      "lng": 28.6228597
    },
    {
      "lat": 41.1066739,
      "lng": 28.6222285
    },
    {
      "lat": 41.100396,
      "lng": 28.625174
    },
    {
      "lat": 41.0965592,
      "lng": 28.6292556
    },
    {
      "lat": 41.0931661,
      "lng": 28.6310229
    },
    {
      "lat": 41.092189,
      "lng": 28.6296336
    },
    {
      "lat": 41.0887553,
      "lng": 28.6335702
    },
    {
      "lat": 41.0856899,
      "lng": 28.6303674
    },
    {
      "lat": 41.0855094,
      "lng": 28.628515
    },
    {
      "lat": 41.0840167,
      "lng": 28.6293341
    },
    {
      "lat": 41.0799931,
      "lng": 28.6258617
    },
    {
      "lat": 41.0686819,
      "lng": 28.620542
    },
    {
      "lat": 41.0525846,
      "lng": 28.6280891
    },
    {
      "lat": 41.0437759,
      "lng": 28.6276988
    },
    {
      "lat": 41.0340122,
      "lng": 28.623388
    },
    {
      "lat": 41.0250326,
      "lng": 28.6284934
    },
    {
      "lat": 41.0210158,
      "lng": 28.6288213
    },
    {
      "lat": 41.0185131,
      "lng": 28.6334213
    },
    {
      "lat": 41.0163711,
      "lng": 28.6317508
    },
    {
      "lat": 41.0167152,
      "lng": 28.6264259
    },
    {
      "lat": 41.0097129,
      "lng": 28.6258419
    },
    {
      "lat": 41.0031476,
      "lng": 28.6195554
    },
    {
      "lat": 40.9916961,
      "lng": 28.6126486
    },
    {
      "lat": 40.9932322,
      "lng": 28.6092207
    },
    {
      "lat": 40.9975246,
      "lng": 28.605012
    },
    {
      "lat": 40.9963423,
      "lng": 28.6026961
    },
    {
      "lat": 40.9980361,
      "lng": 28.6016603
    },
    {
      "lat": 40.9970265,
      "lng": 28.5969977
    },
    {
      "lat": 41.0045,
      "lng": 28.5977027
    },
    {
      "lat": 41.0084417,
      "lng": 28.5998576
    },
    {
      "lat": 41.013039,
      "lng": 28.5968494
    },
    {
      "lat": 41.0154687,
      "lng": 28.5921994
    }
  ],
  "Çatalca": [
    {
      "lat": 41.4612263,
      "lng": 28.3590288
    },
    {
      "lat": 41.431069,
      "lng": 28.432854
    },
    {
      "lat": 41.41749,
      "lng": 28.471433
    },
    {
      "lat": 41.408107,
      "lng": 28.492361
    },
    {
      "lat": 41.4076459,
      "lng": 28.4932054
    },
    {
      "lat": 41.4049443,
      "lng": 28.491152
    },
    {
      "lat": 41.3961571,
      "lng": 28.4912866
    },
    {
      "lat": 41.3943642,
      "lng": 28.4902094
    },
    {
      "lat": 41.390082,
      "lng": 28.4913939
    },
    {
      "lat": 41.3876916,
      "lng": 28.4955893
    },
    {
      "lat": 41.3831754,
      "lng": 28.5196667
    },
    {
      "lat": 41.3711307,
      "lng": 28.5342134
    },
    {
      "lat": 41.3660487,
      "lng": 28.5653133
    },
    {
      "lat": 41.3536243,
      "lng": 28.5730883
    },
    {
      "lat": 41.3093727,
      "lng": 28.5572727
    },
    {
      "lat": 41.3060196,
      "lng": 28.5579821
    },
    {
      "lat": 41.3017914,
      "lng": 28.5561239
    },
    {
      "lat": 41.2950744,
      "lng": 28.5567164
    },
    {
      "lat": 41.2869604,
      "lng": 28.551869
    },
    {
      "lat": 41.2788656,
      "lng": 28.5521922
    },
    {
      "lat": 41.2757084,
      "lng": 28.5445171
    },
    {
      "lat": 41.2703448,
      "lng": 28.5445979
    },
    {
      "lat": 41.2668835,
      "lng": 28.5467523
    },
    {
      "lat": 41.2641508,
      "lng": 28.5465369
    },
    {
      "lat": 41.2596771,
      "lng": 28.5505764
    },
    {
      "lat": 41.2610536,
      "lng": 28.5633681
    },
    {
      "lat": 41.2594746,
      "lng": 28.5668152
    },
    {
      "lat": 41.2585839,
      "lng": 28.5750288
    },
    {
      "lat": 41.2567213,
      "lng": 28.5762407
    },
    {
      "lat": 41.2554459,
      "lng": 28.574598
    },
    {
      "lat": 41.2535226,
      "lng": 28.5761868
    },
    {
      "lat": 41.2529152,
      "lng": 28.5753251
    },
    {
      "lat": 41.2500604,
      "lng": 28.5763484
    },
    {
      "lat": 41.2486026,
      "lng": 28.5752443
    },
    {
      "lat": 41.2476307,
      "lng": 28.5775603
    },
    {
      "lat": 41.2412321,
      "lng": 28.5761868
    },
    {
      "lat": 41.2384781,
      "lng": 28.5781797
    },
    {
      "lat": 41.2363315,
      "lng": 28.5780719
    },
    {
      "lat": 41.2337595,
      "lng": 28.5752443
    },
    {
      "lat": 41.2315722,
      "lng": 28.578422
    },
    {
      "lat": 41.2293888,
      "lng": 28.5792248
    },
    {
      "lat": 41.231693,
      "lng": 28.5824573
    },
    {
      "lat": 41.2292072,
      "lng": 28.5818319
    },
    {
      "lat": 41.2204634,
      "lng": 28.5837967
    },
    {
      "lat": 41.2172611,
      "lng": 28.582405
    },
    {
      "lat": 41.2163374,
      "lng": 28.583633
    },
    {
      "lat": 41.2076812,
      "lng": 28.5861803
    },
    {
      "lat": 41.2052742,
      "lng": 28.5857705
    },
    {
      "lat": 41.1894304,
      "lng": 28.5951003
    },
    {
      "lat": 41.171612,
      "lng": 28.594276
    },
    {
      "lat": 41.1666201,
      "lng": 28.591738
    },
    {
      "lat": 41.1625524,
      "lng": 28.5847792
    },
    {
      "lat": 41.1520736,
      "lng": 28.5803582
    },
    {
      "lat": 41.1408534,
      "lng": 28.5679142
    },
    {
      "lat": 41.1383255,
      "lng": 28.5704521
    },
    {
      "lat": 41.1287679,
      "lng": 28.5743818
    },
    {
      "lat": 41.1183454,
      "lng": 28.5621833
    },
    {
      "lat": 41.1155572,
      "lng": 28.5624499
    },
    {
      "lat": 41.1040858,
      "lng": 28.5593318
    },
    {
      "lat": 41.093384,
      "lng": 28.5535132
    },
    {
      "lat": 41.093082,
      "lng": 28.5465481
    },
    {
      "lat": 41.1015737,
      "lng": 28.5374628
    },
    {
      "lat": 41.1077375,
      "lng": 28.5228753
    },
    {
      "lat": 41.1023072,
      "lng": 28.5083316
    },
    {
      "lat": 41.0855363,
      "lng": 28.5157559
    },
    {
      "lat": 41.0727642,
      "lng": 28.5251651
    },
    {
      "lat": 41.0698326,
      "lng": 28.5208251
    },
    {
      "lat": 41.0715078,
      "lng": 28.5177697
    },
    {
      "lat": 41.0712461,
      "lng": 28.5156864
    },
    {
      "lat": 41.0685761,
      "lng": 28.5149573
    },
    {
      "lat": 41.0680002,
      "lng": 28.5102353
    },
    {
      "lat": 41.0658275,
      "lng": 28.5062425
    },
    {
      "lat": 41.0614819,
      "lng": 28.5035343
    },
    {
      "lat": 41.0597016,
      "lng": 28.5003747
    },
    {
      "lat": 41.0573978,
      "lng": 28.4894378
    },
    {
      "lat": 41.0581308,
      "lng": 28.4851672
    },
    {
      "lat": 41.0568176,
      "lng": 28.4842747
    },
    {
      "lat": 41.0571457,
      "lng": 28.4805038
    },
    {
      "lat": 41.0583487,
      "lng": 28.4807938
    },
    {
      "lat": 41.0677628,
      "lng": 28.4718955
    },
    {
      "lat": 41.0681593,
      "lng": 28.4566948
    },
    {
      "lat": 41.0759313,
      "lng": 28.4440713
    },
    {
      "lat": 41.0786671,
      "lng": 28.4327628
    },
    {
      "lat": 41.0764467,
      "lng": 28.4292387
    },
    {
      "lat": 41.0752076,
      "lng": 28.4221512
    },
    {
      "lat": 41.0780327,
      "lng": 28.4157737
    },
    {
      "lat": 41.0807089,
      "lng": 28.4145245
    },
    {
      "lat": 41.0822453,
      "lng": 28.4116974
    },
    {
      "lat": 41.0852666,
      "lng": 28.4016971
    },
    {
      "lat": 41.08323,
      "lng": 28.3988001
    },
    {
      "lat": 41.0838809,
      "lng": 28.3973238
    },
    {
      "lat": 41.0779388,
      "lng": 28.393229
    },
    {
      "lat": 41.0806264,
      "lng": 28.3897193
    },
    {
      "lat": 41.0866943,
      "lng": 28.3906942
    },
    {
      "lat": 41.0942101,
      "lng": 28.3954575
    },
    {
      "lat": 41.0983666,
      "lng": 28.3912792
    },
    {
      "lat": 41.1067206,
      "lng": 28.3900535
    },
    {
      "lat": 41.1122824,
      "lng": 28.3875465
    },
    {
      "lat": 41.1239501,
      "lng": 28.3871565
    },
    {
      "lat": 41.1281256,
      "lng": 28.3803041
    },
    {
      "lat": 41.1292796,
      "lng": 28.3885772
    },
    {
      "lat": 41.1368535,
      "lng": 28.3859866
    },
    {
      "lat": 41.1438182,
      "lng": 28.3818083
    },
    {
      "lat": 41.1485797,
      "lng": 28.3850952
    },
    {
      "lat": 41.1542848,
      "lng": 28.3812512
    },
    {
      "lat": 41.1600103,
      "lng": 28.3838417
    },
    {
      "lat": 41.161667,
      "lng": 28.3790506
    },
    {
      "lat": 41.1631979,
      "lng": 28.3779364
    },
    {
      "lat": 41.1618138,
      "lng": 28.3763208
    },
    {
      "lat": 41.1620235,
      "lng": 28.3708054
    },
    {
      "lat": 41.1717743,
      "lng": 28.3697469
    },
    {
      "lat": 41.173284,
      "lng": 28.3652621
    },
    {
      "lat": 41.1770371,
      "lng": 28.3691619
    },
    {
      "lat": 41.1823623,
      "lng": 28.3724489
    },
    {
      "lat": 41.1836411,
      "lng": 28.3720589
    },
    {
      "lat": 41.1843958,
      "lng": 28.3744266
    },
    {
      "lat": 41.1864502,
      "lng": 28.3742038
    },
    {
      "lat": 41.1885675,
      "lng": 28.3714182
    },
    {
      "lat": 41.1887563,
      "lng": 28.3683328
    },
    {
      "lat": 41.192152,
      "lng": 28.3674349
    },
    {
      "lat": 41.1938079,
      "lng": 28.3695797
    },
    {
      "lat": 41.1939966,
      "lng": 28.3735352
    },
    {
      "lat": 41.195338,
      "lng": 28.3748166
    },
    {
      "lat": 41.1958201,
      "lng": 28.373006
    },
    {
      "lat": 41.1968891,
      "lng": 28.3733124
    },
    {
      "lat": 41.2013953,
      "lng": 28.3784378
    },
    {
      "lat": 41.2023594,
      "lng": 28.3764879
    },
    {
      "lat": 41.2055198,
      "lng": 28.3752582
    },
    {
      "lat": 41.205503,
      "lng": 28.3738138
    },
    {
      "lat": 41.2085646,
      "lng": 28.3743191
    },
    {
      "lat": 41.2093456,
      "lng": 28.3699439
    },
    {
      "lat": 41.2077786,
      "lng": 28.3686551
    },
    {
      "lat": 41.2082396,
      "lng": 28.3677318
    },
    {
      "lat": 41.2123327,
      "lng": 28.3662989
    },
    {
      "lat": 41.2141593,
      "lng": 28.361643
    },
    {
      "lat": 41.2160662,
      "lng": 28.3587419
    },
    {
      "lat": 41.2187721,
      "lng": 28.3575041
    },
    {
      "lat": 41.2213656,
      "lng": 28.3522536
    },
    {
      "lat": 41.2343965,
      "lng": 28.346404
    },
    {
      "lat": 41.2378109,
      "lng": 28.3472954
    },
    {
      "lat": 41.2389839,
      "lng": 28.3441198
    },
    {
      "lat": 41.2409319,
      "lng": 28.3440641
    },
    {
      "lat": 41.2409319,
      "lng": 28.339663
    },
    {
      "lat": 41.2389839,
      "lng": 28.3347047
    },
    {
      "lat": 41.2402407,
      "lng": 28.3321977
    },
    {
      "lat": 41.2387326,
      "lng": 28.3289665
    },
    {
      "lat": 41.242419,
      "lng": 28.3237296
    },
    {
      "lat": 41.2443879,
      "lng": 28.3169051
    },
    {
      "lat": 41.2506919,
      "lng": 28.3181585
    },
    {
      "lat": 41.2576864,
      "lng": 28.3111947
    },
    {
      "lat": 41.2589218,
      "lng": 28.3076292
    },
    {
      "lat": 41.2673392,
      "lng": 28.3056793
    },
    {
      "lat": 41.2687838,
      "lng": 28.3022531
    },
    {
      "lat": 41.2750436,
      "lng": 28.3026709
    },
    {
      "lat": 41.2752248,
      "lng": 28.2951941
    },
    {
      "lat": 41.2797747,
      "lng": 28.3003868
    },
    {
      "lat": 41.2823495,
      "lng": 28.305735
    },
    {
      "lat": 41.2850078,
      "lng": 28.3070721
    },
    {
      "lat": 41.2863475,
      "lng": 28.3095234
    },
    {
      "lat": 41.2892778,
      "lng": 28.3096905
    },
    {
      "lat": 41.2907847,
      "lng": 28.3131167
    },
    {
      "lat": 41.3045132,
      "lng": 28.3182978
    },
    {
      "lat": 41.3074635,
      "lng": 28.3234353
    },
    {
      "lat": 41.3102883,
      "lng": 28.3102476
    },
    {
      "lat": 41.3080913,
      "lng": 28.3048436
    },
    {
      "lat": 41.308468,
      "lng": 28.2996625
    },
    {
      "lat": 41.3046532,
      "lng": 28.2894043
    },
    {
      "lat": 41.3117239,
      "lng": 28.2817742
    },
    {
      "lat": 41.3109419,
      "lng": 28.2779519
    },
    {
      "lat": 41.3180226,
      "lng": 28.267341
    },
    {
      "lat": 41.3244814,
      "lng": 28.2654442
    },
    {
      "lat": 41.3333917,
      "lng": 28.2737851
    },
    {
      "lat": 41.3340453,
      "lng": 28.2758307
    },
    {
      "lat": 41.3351238,
      "lng": 28.2746556
    },
    {
      "lat": 41.3396335,
      "lng": 28.276353
    },
    {
      "lat": 41.3416595,
      "lng": 28.2797044
    },
    {
      "lat": 41.3463649,
      "lng": 28.2814018
    },
    {
      "lat": 41.3538143,
      "lng": 28.2728275
    },
    {
      "lat": 41.3551212,
      "lng": 28.2726534
    },
    {
      "lat": 41.3545658,
      "lng": 28.2680834
    },
    {
      "lat": 41.3471491,
      "lng": 28.2635134
    },
    {
      "lat": 41.3456134,
      "lng": 28.250195
    },
    {
      "lat": 41.3440449,
      "lng": 28.2480623
    },
    {
      "lat": 41.345352,
      "lng": 28.2417948
    },
    {
      "lat": 41.342019,
      "lng": 28.2331335
    },
    {
      "lat": 41.3422804,
      "lng": 28.22778
    },
    {
      "lat": 41.3457767,
      "lng": 28.2186399
    },
    {
      "lat": 41.3407772,
      "lng": 28.2132865
    },
    {
      "lat": 41.3372153,
      "lng": 28.2128077
    },
    {
      "lat": 41.3355486,
      "lng": 28.2111973
    },
    {
      "lat": 41.3413654,
      "lng": 28.2082377
    },
    {
      "lat": 41.3451232,
      "lng": 28.204364
    },
    {
      "lat": 41.3583228,
      "lng": 28.1597953
    },
    {
      "lat": 41.3582248,
      "lng": 28.1423856
    },
    {
      "lat": 41.3606749,
      "lng": 28.1350735
    },
    {
      "lat": 41.3634843,
      "lng": 28.1318092
    },
    {
      "lat": 41.3561013,
      "lng": 28.1338113
    },
    {
      "lat": 41.3543044,
      "lng": 28.1355523
    },
    {
      "lat": 41.3504491,
      "lng": 28.1343771
    },
    {
      "lat": 41.3478972,
      "lng": 28.1352265
    },
    {
      "lat": 41.3359408,
      "lng": 28.125063
    },
    {
      "lat": 41.3335878,
      "lng": 28.1273698
    },
    {
      "lat": 41.3238153,
      "lng": 28.1302859
    },
    {
      "lat": 41.3204812,
      "lng": 28.1338984
    },
    {
      "lat": 41.3204159,
      "lng": 28.1376415
    },
    {
      "lat": 41.3183238,
      "lng": 28.1388166
    },
    {
      "lat": 41.3177681,
      "lng": 28.134116
    },
    {
      "lat": 41.3140741,
      "lng": 28.1325491
    },
    {
      "lat": 41.301683,
      "lng": 28.1178815
    },
    {
      "lat": 41.2983151,
      "lng": 28.1159229
    },
    {
      "lat": 41.2967128,
      "lng": 28.1083932
    },
    {
      "lat": 41.2980208,
      "lng": 28.1086108
    },
    {
      "lat": 41.2989037,
      "lng": 28.10613
    },
    {
      "lat": 41.2970725,
      "lng": 28.1032574
    },
    {
      "lat": 41.2995968,
      "lng": 28.0943794
    },
    {
      "lat": 41.2982549,
      "lng": 28.092881
    },
    {
      "lat": 41.2971476,
      "lng": 28.0935227
    },
    {
      "lat": 41.2957292,
      "lng": 28.0882033
    },
    {
      "lat": 41.2991708,
      "lng": 28.0821233
    },
    {
      "lat": 41.2970434,
      "lng": 28.0788167
    },
    {
      "lat": 41.2998688,
      "lng": 28.0770884
    },
    {
      "lat": 41.3010962,
      "lng": 28.0783645
    },
    {
      "lat": 41.3021638,
      "lng": 28.0764326
    },
    {
      "lat": 41.3119094,
      "lng": 28.0781802
    },
    {
      "lat": 41.321122,
      "lng": 28.0778702
    },
    {
      "lat": 41.3230219,
      "lng": 28.0798265
    },
    {
      "lat": 41.3248533,
      "lng": 28.080497
    },
    {
      "lat": 41.325843,
      "lng": 28.0795005
    },
    {
      "lat": 41.3330359,
      "lng": 28.082119
    },
    {
      "lat": 41.3457801,
      "lng": 28.0886549
    },
    {
      "lat": 41.3524829,
      "lng": 28.0876529
    },
    {
      "lat": 41.3559393,
      "lng": 28.0889015
    },
    {
      "lat": 41.3697686,
      "lng": 28.0892932
    },
    {
      "lat": 41.3773964,
      "lng": 28.0948293
    },
    {
      "lat": 41.3852549,
      "lng": 28.0981188
    },
    {
      "lat": 41.3931746,
      "lng": 28.0980561
    },
    {
      "lat": 41.4038833,
      "lng": 28.1007546
    },
    {
      "lat": 41.4041772,
      "lng": 28.1087631
    },
    {
      "lat": 41.4075396,
      "lng": 28.1129849
    },
    {
      "lat": 41.4099226,
      "lng": 28.1221685
    },
    {
      "lat": 41.4160918,
      "lng": 28.1179902
    },
    {
      "lat": 41.4180175,
      "lng": 28.1152482
    },
    {
      "lat": 41.428559,
      "lng": 28.1102429
    },
    {
      "lat": 41.4447433,
      "lng": 28.1136378
    },
    {
      "lat": 41.4539104,
      "lng": 28.111331
    },
    {
      "lat": 41.4594557,
      "lng": 28.1120709
    },
    {
      "lat": 41.4658485,
      "lng": 28.1112004
    },
    {
      "lat": 41.4692404,
      "lng": 28.1061952
    },
    {
      "lat": 41.4738061,
      "lng": 28.105934
    },
    {
      "lat": 41.4748822,
      "lng": 28.1039754
    },
    {
      "lat": 41.4762192,
      "lng": 28.1046718
    },
    {
      "lat": 41.4763497,
      "lng": 28.0994924
    },
    {
      "lat": 41.4778823,
      "lng": 28.0991443
    },
    {
      "lat": 41.4805236,
      "lng": 28.0927897
    },
    {
      "lat": 41.4900769,
      "lng": 28.0853471
    },
    {
      "lat": 41.4931414,
      "lng": 28.0786008
    },
    {
      "lat": 41.4929458,
      "lng": 28.0729427
    },
    {
      "lat": 41.4940543,
      "lng": 28.0708971
    },
    {
      "lat": 41.4951627,
      "lng": 28.0701572
    },
    {
      "lat": 41.5003785,
      "lng": 28.0734215
    },
    {
      "lat": 41.5088859,
      "lng": 28.0702877
    },
    {
      "lat": 41.5128947,
      "lng": 28.0757282
    },
    {
      "lat": 41.5153716,
      "lng": 28.0754236
    },
    {
      "lat": 41.5167078,
      "lng": 28.077034
    },
    {
      "lat": 41.5176203,
      "lng": 28.0920933
    },
    {
      "lat": 41.5227365,
      "lng": 28.0976209
    },
    {
      "lat": 41.5230298,
      "lng": 28.10502
    },
    {
      "lat": 41.5251153,
      "lng": 28.1062387
    },
    {
      "lat": 41.5342384,
      "lng": 28.1195136
    },
    {
      "lat": 41.5403633,
      "lng": 28.1211675
    },
    {
      "lat": 41.5429694,
      "lng": 28.1159446
    },
    {
      "lat": 41.5437512,
      "lng": 28.1165974
    },
    {
      "lat": 41.5445004,
      "lng": 28.1154658
    },
    {
      "lat": 41.5449891,
      "lng": 28.120297
    },
    {
      "lat": 41.5488654,
      "lng": 28.122038
    },
    {
      "lat": 41.5512106,
      "lng": 28.1186866
    },
    {
      "lat": 41.5529695,
      "lng": 28.1204711
    },
    {
      "lat": 41.552774,
      "lng": 28.1231261
    },
    {
      "lat": 41.5569104,
      "lng": 28.1247365
    },
    {
      "lat": 41.5599718,
      "lng": 28.1222991
    },
    {
      "lat": 41.5608837,
      "lng": 28.117642
    },
    {
      "lat": 41.5633913,
      "lng": 28.1179902
    },
    {
      "lat": 41.5656058,
      "lng": 28.1229955
    },
    {
      "lat": 41.5689598,
      "lng": 28.1237789
    },
    {
      "lat": 41.5689598,
      "lng": 28.1256069
    },
    {
      "lat": 41.5728673,
      "lng": 28.1288713
    },
    {
      "lat": 41.5737464,
      "lng": 28.1281749
    },
    {
      "lat": 41.5757,
      "lng": 28.1332237
    },
    {
      "lat": 41.5766442,
      "lng": 28.1326579
    },
    {
      "lat": 41.581617,
      "lng": 28.1368031
    },
    {
      "lat": 41.5850271,
      "lng": 28.1464828
    },
    {
      "lat": 41.579887,
      "lng": 28.153747
    },
    {
      "lat": 41.580509,
      "lng": 28.15581
    },
    {
      "lat": 41.578348,
      "lng": 28.166369
    },
    {
      "lat": 41.5768,
      "lng": 28.167195
    },
    {
      "lat": 41.574759,
      "lng": 28.165963
    },
    {
      "lat": 41.573839,
      "lng": 28.167997
    },
    {
      "lat": 41.573104,
      "lng": 28.177214
    },
    {
      "lat": 41.5726325,
      "lng": 28.1756312
    },
    {
      "lat": 41.571446,
      "lng": 28.176158
    },
    {
      "lat": 41.572448,
      "lng": 28.178569
    },
    {
      "lat": 41.571508,
      "lng": 28.182654
    },
    {
      "lat": 41.568428,
      "lng": 28.182598
    },
    {
      "lat": 41.568403,
      "lng": 28.184991
    },
    {
      "lat": 41.566846,
      "lng": 28.186671
    },
    {
      "lat": 41.565615,
      "lng": 28.181521
    },
    {
      "lat": 41.56382,
      "lng": 28.181317
    },
    {
      "lat": 41.560978,
      "lng": 28.183146
    },
    {
      "lat": 41.560561,
      "lng": 28.186214
    },
    {
      "lat": 41.558874,
      "lng": 28.188063
    },
    {
      "lat": 41.557589,
      "lng": 28.188211
    },
    {
      "lat": 41.557357,
      "lng": 28.185814
    },
    {
      "lat": 41.553756,
      "lng": 28.186432
    },
    {
      "lat": 41.5524765,
      "lng": 28.1930134
    },
    {
      "lat": 41.5481903,
      "lng": 28.1925174
    },
    {
      "lat": 41.548482,
      "lng": 28.200004
    },
    {
      "lat": 41.5453919,
      "lng": 28.1990551
    },
    {
      "lat": 41.5397415,
      "lng": 28.2059923
    },
    {
      "lat": 41.5384533,
      "lng": 28.2060456
    },
    {
      "lat": 41.5386525,
      "lng": 28.2077754
    },
    {
      "lat": 41.5330348,
      "lng": 28.2140295
    },
    {
      "lat": 41.5292694,
      "lng": 28.2218805
    },
    {
      "lat": 41.528001,
      "lng": 28.219097
    },
    {
      "lat": 41.5246505,
      "lng": 28.2204801
    },
    {
      "lat": 41.5231208,
      "lng": 28.224226
    },
    {
      "lat": 41.5249526,
      "lng": 28.2288354
    },
    {
      "lat": 41.5236242,
      "lng": 28.2322508
    },
    {
      "lat": 41.521738,
      "lng": 28.2314879
    },
    {
      "lat": 41.5201904,
      "lng": 28.2325524
    },
    {
      "lat": 41.5190347,
      "lng": 28.23595
    },
    {
      "lat": 41.5170088,
      "lng": 28.2373783
    },
    {
      "lat": 41.5143784,
      "lng": 28.247101
    },
    {
      "lat": 41.5118011,
      "lng": 28.2477841
    },
    {
      "lat": 41.5113427,
      "lng": 28.2467994
    },
    {
      "lat": 41.5105256,
      "lng": 28.2494252
    },
    {
      "lat": 41.5115486,
      "lng": 28.2503567
    },
    {
      "lat": 41.5077421,
      "lng": 28.2561406
    },
    {
      "lat": 41.5072705,
      "lng": 28.2599641
    },
    {
      "lat": 41.5048988,
      "lng": 28.2618093
    },
    {
      "lat": 41.5039022,
      "lng": 28.2610197
    },
    {
      "lat": 41.5023343,
      "lng": 28.2619335
    },
    {
      "lat": 41.499989,
      "lng": 28.2684892
    },
    {
      "lat": 41.4962483,
      "lng": 28.2722594
    },
    {
      "lat": 41.495524,
      "lng": 28.2783139
    },
    {
      "lat": 41.4915591,
      "lng": 28.2848404
    },
    {
      "lat": 41.4615464,
      "lng": 28.3583811
    }
  ],
  "Tuzla": [
    {
      "lat": 40.8173941,
      "lng": 29.2691118
    },
    {
      "lat": 40.8200899,
      "lng": 29.2703255
    },
    {
      "lat": 40.8207043,
      "lng": 29.2755419
    },
    {
      "lat": 40.8229127,
      "lng": 29.2758305
    },
    {
      "lat": 40.825247,
      "lng": 29.2791186
    },
    {
      "lat": 40.8275,
      "lng": 29.279745
    },
    {
      "lat": 40.8317446,
      "lng": 29.2776769
    },
    {
      "lat": 40.8318091,
      "lng": 29.2716835
    },
    {
      "lat": 40.8372414,
      "lng": 29.2641047
    },
    {
      "lat": 40.8372186,
      "lng": 29.2657227
    },
    {
      "lat": 40.8351315,
      "lng": 29.2667864
    },
    {
      "lat": 40.8364939,
      "lng": 29.2694294
    },
    {
      "lat": 40.8378846,
      "lng": 29.2685188
    },
    {
      "lat": 40.8378735,
      "lng": 29.2662048
    },
    {
      "lat": 40.8383748,
      "lng": 29.268309
    },
    {
      "lat": 40.8389333,
      "lng": 29.265198
    },
    {
      "lat": 40.8398989,
      "lng": 29.2666972
    },
    {
      "lat": 40.8390861,
      "lng": 29.2646742
    },
    {
      "lat": 40.8399621,
      "lng": 29.2627038
    },
    {
      "lat": 40.8444719,
      "lng": 29.2662249
    },
    {
      "lat": 40.8455976,
      "lng": 29.2662797
    },
    {
      "lat": 40.8448985,
      "lng": 29.2652772
    },
    {
      "lat": 40.8456865,
      "lng": 29.2668201
    },
    {
      "lat": 40.8496677,
      "lng": 29.26776
    },
    {
      "lat": 40.8492056,
      "lng": 29.2708301
    },
    {
      "lat": 40.8506284,
      "lng": 29.2712694
    },
    {
      "lat": 40.8454408,
      "lng": 29.2703853
    },
    {
      "lat": 40.8422982,
      "lng": 29.2674499
    },
    {
      "lat": 40.84079,
      "lng": 29.269722
    },
    {
      "lat": 40.837296,
      "lng": 29.271124
    },
    {
      "lat": 40.8339168,
      "lng": 29.2783213
    },
    {
      "lat": 40.8353741,
      "lng": 29.2798979
    },
    {
      "lat": 40.8342689,
      "lng": 29.2822243
    },
    {
      "lat": 40.8356843,
      "lng": 29.2802702
    },
    {
      "lat": 40.8397082,
      "lng": 29.2842481
    },
    {
      "lat": 40.8415175,
      "lng": 29.2832261
    },
    {
      "lat": 40.8440253,
      "lng": 29.2857919
    },
    {
      "lat": 40.842967,
      "lng": 29.2893968
    },
    {
      "lat": 40.8450182,
      "lng": 29.29125
    },
    {
      "lat": 40.848069,
      "lng": 29.2911
    },
    {
      "lat": 40.854434,
      "lng": 29.287262
    },
    {
      "lat": 40.8573893,
      "lng": 29.2876996
    },
    {
      "lat": 40.8555485,
      "lng": 29.2912096
    },
    {
      "lat": 40.8576803,
      "lng": 29.2931994
    },
    {
      "lat": 40.857493,
      "lng": 29.2947501
    },
    {
      "lat": 40.859443,
      "lng": 29.2947361
    },
    {
      "lat": 40.859239,
      "lng": 29.296331
    },
    {
      "lat": 40.8638248,
      "lng": 29.2981333
    },
    {
      "lat": 40.8638361,
      "lng": 29.3039069
    },
    {
      "lat": 40.8611361,
      "lng": 29.3060118
    },
    {
      "lat": 40.863746,
      "lng": 29.3151799
    },
    {
      "lat": 40.8659036,
      "lng": 29.3149214
    },
    {
      "lat": 40.8685643,
      "lng": 29.312143
    },
    {
      "lat": 40.8743358,
      "lng": 29.312002
    },
    {
      "lat": 40.8755461,
      "lng": 29.3072724
    },
    {
      "lat": 40.8767795,
      "lng": 29.3065501
    },
    {
      "lat": 40.8768208,
      "lng": 29.3100322
    },
    {
      "lat": 40.8788226,
      "lng": 29.3145673
    },
    {
      "lat": 40.8861673,
      "lng": 29.3247064
    },
    {
      "lat": 40.8903159,
      "lng": 29.3279254
    },
    {
      "lat": 40.8961337,
      "lng": 29.3291482
    },
    {
      "lat": 40.8982228,
      "lng": 29.3266359
    },
    {
      "lat": 40.8999699,
      "lng": 29.326598
    },
    {
      "lat": 40.9016025,
      "lng": 29.3293263
    },
    {
      "lat": 40.9089799,
      "lng": 29.3279394
    },
    {
      "lat": 40.9117977,
      "lng": 29.3348207
    },
    {
      "lat": 40.9138595,
      "lng": 29.3358211
    },
    {
      "lat": 40.9160816,
      "lng": 29.3351239
    },
    {
      "lat": 40.9263433,
      "lng": 29.3385797
    },
    {
      "lat": 40.9310924,
      "lng": 29.3366223
    },
    {
      "lat": 40.9331775,
      "lng": 29.34253
    },
    {
      "lat": 40.9351111,
      "lng": 29.3556702
    },
    {
      "lat": 40.9422114,
      "lng": 29.3727896
    },
    {
      "lat": 40.9452886,
      "lng": 29.3732493
    },
    {
      "lat": 40.948218,
      "lng": 29.3761846
    },
    {
      "lat": 40.948062,
      "lng": 29.3822645
    },
    {
      "lat": 40.9513496,
      "lng": 29.3845965
    },
    {
      "lat": 40.9524948,
      "lng": 29.3899074
    },
    {
      "lat": 40.954592,
      "lng": 29.3900811
    },
    {
      "lat": 40.9531322,
      "lng": 29.3910926
    },
    {
      "lat": 40.9542212,
      "lng": 29.3958813
    },
    {
      "lat": 40.9591567,
      "lng": 29.399029
    },
    {
      "lat": 40.9645165,
      "lng": 29.3999806
    },
    {
      "lat": 40.9600886,
      "lng": 29.4067032
    },
    {
      "lat": 40.9695295,
      "lng": 29.4133865
    },
    {
      "lat": 40.9728727,
      "lng": 29.4182377
    },
    {
      "lat": 40.9754561,
      "lng": 29.4463607
    },
    {
      "lat": 40.9800405,
      "lng": 29.4539863
    },
    {
      "lat": 40.9707317,
      "lng": 29.4563809
    },
    {
      "lat": 40.9685356,
      "lng": 29.4548478
    },
    {
      "lat": 40.961071,
      "lng": 29.4547329
    },
    {
      "lat": 40.9596743,
      "lng": 29.4533954
    },
    {
      "lat": 40.9543506,
      "lng": 29.45658
    },
    {
      "lat": 40.9522608,
      "lng": 29.4562804
    },
    {
      "lat": 40.9475126,
      "lng": 29.4519701
    },
    {
      "lat": 40.9439448,
      "lng": 29.4437058
    },
    {
      "lat": 40.9437888,
      "lng": 29.4402575
    },
    {
      "lat": 40.9404665,
      "lng": 29.4407017
    },
    {
      "lat": 40.9379749,
      "lng": 29.4374215
    },
    {
      "lat": 40.9357043,
      "lng": 29.440116
    },
    {
      "lat": 40.9338969,
      "lng": 29.4389177
    },
    {
      "lat": 40.932952,
      "lng": 29.4424885
    },
    {
      "lat": 40.9201202,
      "lng": 29.4423206
    },
    {
      "lat": 40.9163423,
      "lng": 29.4442851
    },
    {
      "lat": 40.915261,
      "lng": 29.4503498
    },
    {
      "lat": 40.9170476,
      "lng": 29.4525576
    },
    {
      "lat": 40.9146308,
      "lng": 29.4561889
    },
    {
      "lat": 40.9123163,
      "lng": 29.4562046
    },
    {
      "lat": 40.9005326,
      "lng": 29.4421732
    },
    {
      "lat": 40.8992333,
      "lng": 29.4345269
    },
    {
      "lat": 40.8992876,
      "lng": 29.4220614
    },
    {
      "lat": 40.8977971,
      "lng": 29.4160655
    },
    {
      "lat": 40.8953937,
      "lng": 29.4150687
    },
    {
      "lat": 40.8890802,
      "lng": 29.4159918
    },
    {
      "lat": 40.8870493,
      "lng": 29.4144954
    },
    {
      "lat": 40.8808849,
      "lng": 29.4149297
    },
    {
      "lat": 40.8790203,
      "lng": 29.4137137
    },
    {
      "lat": 40.8797887,
      "lng": 29.4035705
    },
    {
      "lat": 40.8762577,
      "lng": 29.3965817
    },
    {
      "lat": 40.8720852,
      "lng": 29.3800976
    },
    {
      "lat": 40.8684753,
      "lng": 29.3742157
    },
    {
      "lat": 40.8639966,
      "lng": 29.3711687
    },
    {
      "lat": 40.8628769,
      "lng": 29.3672849
    },
    {
      "lat": 40.8594365,
      "lng": 29.3663622
    },
    {
      "lat": 40.8583654,
      "lng": 29.3643881
    },
    {
      "lat": 40.8559379,
      "lng": 29.3661708
    },
    {
      "lat": 40.855846,
      "lng": 29.3680846
    },
    {
      "lat": 40.8518765,
      "lng": 29.3629726
    },
    {
      "lat": 40.8491345,
      "lng": 29.3616286
    },
    {
      "lat": 40.8490502,
      "lng": 29.3631302
    },
    {
      "lat": 40.8399838,
      "lng": 29.3682668
    },
    {
      "lat": 40.8379047,
      "lng": 29.3712344
    },
    {
      "lat": 40.8340219,
      "lng": 29.3697851
    },
    {
      "lat": 40.8311551,
      "lng": 29.3663369
    },
    {
      "lat": 40.8271596,
      "lng": 29.3641309
    },
    {
      "lat": 40.8189761,
      "lng": 29.3642175
    },
    {
      "lat": 40.8169157,
      "lng": 29.3628441
    },
    {
      "lat": 40.8222765,
      "lng": 29.3545349
    },
    {
      "lat": 40.8240644,
      "lng": 29.348538
    },
    {
      "lat": 40.8106872,
      "lng": 29.3400297
    },
    {
      "lat": 40.8126713,
      "lng": 29.3359377
    },
    {
      "lat": 40.8113571,
      "lng": 29.3361566
    },
    {
      "lat": 40.8140964,
      "lng": 29.3346825
    },
    {
      "lat": 40.8166107,
      "lng": 29.3297032
    },
    {
      "lat": 40.8181697,
      "lng": 29.325637
    },
    {
      "lat": 40.8171101,
      "lng": 29.3249289
    },
    {
      "lat": 40.8183726,
      "lng": 29.3250576
    },
    {
      "lat": 40.8184826,
      "lng": 29.3241555
    },
    {
      "lat": 40.8166476,
      "lng": 29.3245203
    },
    {
      "lat": 40.8150205,
      "lng": 29.3228606
    },
    {
      "lat": 40.8165826,
      "lng": 29.324177
    },
    {
      "lat": 40.8170535,
      "lng": 29.3233616
    },
    {
      "lat": 40.815998,
      "lng": 29.3221814
    },
    {
      "lat": 40.8177568,
      "lng": 29.3206531
    },
    {
      "lat": 40.8163228,
      "lng": 29.3215806
    },
    {
      "lat": 40.815359,
      "lng": 29.32103
    },
    {
      "lat": 40.8169074,
      "lng": 29.3204326
    },
    {
      "lat": 40.815295,
      "lng": 29.3206665
    },
    {
      "lat": 40.8174401,
      "lng": 29.3200416
    },
    {
      "lat": 40.8171316,
      "lng": 29.318156
    },
    {
      "lat": 40.8136723,
      "lng": 29.3204992
    },
    {
      "lat": 40.8137414,
      "lng": 29.3177024
    },
    {
      "lat": 40.8160857,
      "lng": 29.315915
    },
    {
      "lat": 40.8136351,
      "lng": 29.3145318
    },
    {
      "lat": 40.8128509,
      "lng": 29.317904
    },
    {
      "lat": 40.8132129,
      "lng": 29.312783
    },
    {
      "lat": 40.8113965,
      "lng": 29.3090298
    },
    {
      "lat": 40.8147269,
      "lng": 29.3018458
    },
    {
      "lat": 40.8155178,
      "lng": 29.3023071
    },
    {
      "lat": 40.8163756,
      "lng": 29.2955295
    },
    {
      "lat": 40.8141017,
      "lng": 29.2932895
    },
    {
      "lat": 40.8117144,
      "lng": 29.2973987
    },
    {
      "lat": 40.8138894,
      "lng": 29.287894
    },
    {
      "lat": 40.8123437,
      "lng": 29.284905
    },
    {
      "lat": 40.8142081,
      "lng": 29.27735
    },
    {
      "lat": 40.8116159,
      "lng": 29.2709398
    },
    {
      "lat": 40.8114717,
      "lng": 29.2651925
    },
    {
      "lat": 40.8094354,
      "lng": 29.2646822
    },
    {
      "lat": 40.809947,
      "lng": 29.2620772
    },
    {
      "lat": 40.8088111,
      "lng": 29.2616819
    },
    {
      "lat": 40.8082309,
      "lng": 29.2643287
    },
    {
      "lat": 40.8095056,
      "lng": 29.265518
    },
    {
      "lat": 40.8050142,
      "lng": 29.263601
    },
    {
      "lat": 40.8027042,
      "lng": 29.2571419
    },
    {
      "lat": 40.8079769,
      "lng": 29.2586727
    },
    {
      "lat": 40.8145617,
      "lng": 29.2545791
    },
    {
      "lat": 40.8145773,
      "lng": 29.2584573
    },
    {
      "lat": 40.8188148,
      "lng": 29.2639697
    },
    {
      "lat": 40.8188473,
      "lng": 29.2663537
    },
    {
      "lat": 40.816441,
      "lng": 29.2619533
    },
    {
      "lat": 40.8149561,
      "lng": 29.2641648
    },
    {
      "lat": 40.8150613,
      "lng": 29.2673703
    },
    {
      "lat": 40.8172026,
      "lng": 29.2691869
    }
  ],
  "Pendik": [
    {
      "lat": 40.9643294,
      "lng": 29.4002646
    },
    {
      "lat": 40.9591567,
      "lng": 29.399029
    },
    {
      "lat": 40.9534453,
      "lng": 29.3944899
    },
    {
      "lat": 40.9531322,
      "lng": 29.3910926
    },
    {
      "lat": 40.954592,
      "lng": 29.3900811
    },
    {
      "lat": 40.9524948,
      "lng": 29.3899074
    },
    {
      "lat": 40.9513496,
      "lng": 29.3845965
    },
    {
      "lat": 40.948062,
      "lng": 29.3822645
    },
    {
      "lat": 40.948218,
      "lng": 29.3761846
    },
    {
      "lat": 40.9452886,
      "lng": 29.3732493
    },
    {
      "lat": 40.9422114,
      "lng": 29.3727896
    },
    {
      "lat": 40.9351111,
      "lng": 29.3556702
    },
    {
      "lat": 40.9331775,
      "lng": 29.34253
    },
    {
      "lat": 40.9310924,
      "lng": 29.3366223
    },
    {
      "lat": 40.9263433,
      "lng": 29.3385797
    },
    {
      "lat": 40.9160816,
      "lng": 29.3351239
    },
    {
      "lat": 40.9138595,
      "lng": 29.3358211
    },
    {
      "lat": 40.9117977,
      "lng": 29.3348207
    },
    {
      "lat": 40.9089799,
      "lng": 29.3279394
    },
    {
      "lat": 40.9016025,
      "lng": 29.3293263
    },
    {
      "lat": 40.8999699,
      "lng": 29.326598
    },
    {
      "lat": 40.8982228,
      "lng": 29.3266359
    },
    {
      "lat": 40.8961337,
      "lng": 29.3291482
    },
    {
      "lat": 40.8903159,
      "lng": 29.3279254
    },
    {
      "lat": 40.8861673,
      "lng": 29.3247064
    },
    {
      "lat": 40.8788226,
      "lng": 29.3145673
    },
    {
      "lat": 40.8768208,
      "lng": 29.3100322
    },
    {
      "lat": 40.8767795,
      "lng": 29.3065501
    },
    {
      "lat": 40.8755461,
      "lng": 29.3072724
    },
    {
      "lat": 40.8744284,
      "lng": 29.3118737
    },
    {
      "lat": 40.8727611,
      "lng": 29.3126549
    },
    {
      "lat": 40.8685643,
      "lng": 29.312143
    },
    {
      "lat": 40.8659036,
      "lng": 29.3149214
    },
    {
      "lat": 40.863746,
      "lng": 29.3151799
    },
    {
      "lat": 40.8621545,
      "lng": 29.3121245
    },
    {
      "lat": 40.8612397,
      "lng": 29.3049495
    },
    {
      "lat": 40.8638361,
      "lng": 29.3039069
    },
    {
      "lat": 40.8638248,
      "lng": 29.2981333
    },
    {
      "lat": 40.859239,
      "lng": 29.296331
    },
    {
      "lat": 40.859443,
      "lng": 29.2947361
    },
    {
      "lat": 40.857493,
      "lng": 29.2947501
    },
    {
      "lat": 40.8576803,
      "lng": 29.2931994
    },
    {
      "lat": 40.8555485,
      "lng": 29.2912096
    },
    {
      "lat": 40.8573893,
      "lng": 29.2876996
    },
    {
      "lat": 40.854434,
      "lng": 29.287262
    },
    {
      "lat": 40.854277,
      "lng": 29.2835775
    },
    {
      "lat": 40.855884,
      "lng": 29.278859
    },
    {
      "lat": 40.8557445,
      "lng": 29.2744603
    },
    {
      "lat": 40.8577996,
      "lng": 29.2716534
    },
    {
      "lat": 40.8558036,
      "lng": 29.2700032
    },
    {
      "lat": 40.8567396,
      "lng": 29.2694641
    },
    {
      "lat": 40.8558442,
      "lng": 29.2677339
    },
    {
      "lat": 40.8540033,
      "lng": 29.2675829
    },
    {
      "lat": 40.8538339,
      "lng": 29.2652768
    },
    {
      "lat": 40.8592108,
      "lng": 29.2524295
    },
    {
      "lat": 40.8570556,
      "lng": 29.2592703
    },
    {
      "lat": 40.8599773,
      "lng": 29.2650608
    },
    {
      "lat": 40.8645065,
      "lng": 29.2589082
    },
    {
      "lat": 40.8644421,
      "lng": 29.2566315
    },
    {
      "lat": 40.8594834,
      "lng": 29.2560516
    },
    {
      "lat": 40.8625344,
      "lng": 29.2546783
    },
    {
      "lat": 40.8657152,
      "lng": 29.257163
    },
    {
      "lat": 40.8658902,
      "lng": 29.2562404
    },
    {
      "lat": 40.8671392,
      "lng": 29.2585419
    },
    {
      "lat": 40.8661773,
      "lng": 29.2563952
    },
    {
      "lat": 40.8670417,
      "lng": 29.2574097
    },
    {
      "lat": 40.8744013,
      "lng": 29.2401526
    },
    {
      "lat": 40.8744355,
      "lng": 29.234631
    },
    {
      "lat": 40.8720228,
      "lng": 29.2357009
    },
    {
      "lat": 40.8707458,
      "lng": 29.2336061
    },
    {
      "lat": 40.8676982,
      "lng": 29.2395857
    },
    {
      "lat": 40.8703065,
      "lng": 29.2334607
    },
    {
      "lat": 40.8710551,
      "lng": 29.2271253
    },
    {
      "lat": 40.8755295,
      "lng": 29.2224112
    },
    {
      "lat": 40.8781452,
      "lng": 29.2154413
    },
    {
      "lat": 40.8807444,
      "lng": 29.2179029
    },
    {
      "lat": 40.8847345,
      "lng": 29.2189055
    },
    {
      "lat": 40.8867088,
      "lng": 29.2173577
    },
    {
      "lat": 40.886657,
      "lng": 29.2187358
    },
    {
      "lat": 40.8900572,
      "lng": 29.2187098
    },
    {
      "lat": 40.8896141,
      "lng": 29.2233184
    },
    {
      "lat": 40.8941941,
      "lng": 29.2231272
    },
    {
      "lat": 40.8973735,
      "lng": 29.2245418
    },
    {
      "lat": 40.8923154,
      "lng": 29.2322463
    },
    {
      "lat": 40.8962063,
      "lng": 29.2370812
    },
    {
      "lat": 40.8987584,
      "lng": 29.2376929
    },
    {
      "lat": 40.8982564,
      "lng": 29.2429389
    },
    {
      "lat": 40.900784,
      "lng": 29.24666
    },
    {
      "lat": 40.9043511,
      "lng": 29.2469057
    },
    {
      "lat": 40.9062045,
      "lng": 29.2454146
    },
    {
      "lat": 40.9115987,
      "lng": 29.2458599
    },
    {
      "lat": 40.9138857,
      "lng": 29.2435189
    },
    {
      "lat": 40.9149492,
      "lng": 29.245137
    },
    {
      "lat": 40.9195526,
      "lng": 29.2429545
    },
    {
      "lat": 40.9222886,
      "lng": 29.2496447
    },
    {
      "lat": 40.9312889,
      "lng": 29.255294
    },
    {
      "lat": 40.9335136,
      "lng": 29.2710654
    },
    {
      "lat": 40.9334474,
      "lng": 29.2735908
    },
    {
      "lat": 40.9317408,
      "lng": 29.2735697
    },
    {
      "lat": 40.9326307,
      "lng": 29.2779169
    },
    {
      "lat": 40.9346357,
      "lng": 29.28027
    },
    {
      "lat": 40.9380985,
      "lng": 29.2958505
    },
    {
      "lat": 40.9422824,
      "lng": 29.3024933
    },
    {
      "lat": 40.9492854,
      "lng": 29.3099644
    },
    {
      "lat": 40.9590355,
      "lng": 29.3117751
    },
    {
      "lat": 40.9600343,
      "lng": 29.3108029
    },
    {
      "lat": 40.9589668,
      "lng": 29.3027668
    },
    {
      "lat": 40.9641527,
      "lng": 29.3001648
    },
    {
      "lat": 40.9688849,
      "lng": 29.2935757
    },
    {
      "lat": 40.9757474,
      "lng": 29.2889887
    },
    {
      "lat": 40.9760894,
      "lng": 29.2902062
    },
    {
      "lat": 40.97703,
      "lng": 29.2893285
    },
    {
      "lat": 40.9791249,
      "lng": 29.2900364
    },
    {
      "lat": 40.989246,
      "lng": 29.2875031
    },
    {
      "lat": 40.9966825,
      "lng": 29.2877726
    },
    {
      "lat": 41.0007789,
      "lng": 29.2863608
    },
    {
      "lat": 41.0053185,
      "lng": 29.2877938
    },
    {
      "lat": 41.0112114,
      "lng": 29.295218
    },
    {
      "lat": 41.0139472,
      "lng": 29.2945672
    },
    {
      "lat": 41.0155346,
      "lng": 29.2957515
    },
    {
      "lat": 41.0146257,
      "lng": 29.3025311
    },
    {
      "lat": 41.0161477,
      "lng": 29.3224919
    },
    {
      "lat": 41.0158953,
      "lng": 29.3425625
    },
    {
      "lat": 41.0247285,
      "lng": 29.3537685
    },
    {
      "lat": 41.0258011,
      "lng": 29.3616295
    },
    {
      "lat": 41.0275045,
      "lng": 29.3637202
    },
    {
      "lat": 41.0342545,
      "lng": 29.3592043
    },
    {
      "lat": 41.0392308,
      "lng": 29.359871
    },
    {
      "lat": 41.0423204,
      "lng": 29.3613605
    },
    {
      "lat": 41.0442864,
      "lng": 29.3646376
    },
    {
      "lat": 41.0468141,
      "lng": 29.3638928
    },
    {
      "lat": 41.0492855,
      "lng": 29.3599455
    },
    {
      "lat": 41.0521499,
      "lng": 29.3587538
    },
    {
      "lat": 41.0556514,
      "lng": 29.3597068
    },
    {
      "lat": 41.0598179,
      "lng": 29.363769
    },
    {
      "lat": 41.057791,
      "lng": 29.3696625
    },
    {
      "lat": 41.0546401,
      "lng": 29.3711202
    },
    {
      "lat": 41.0492661,
      "lng": 29.3765297
    },
    {
      "lat": 41.046188,
      "lng": 29.3766268
    },
    {
      "lat": 41.0433053,
      "lng": 29.3749748
    },
    {
      "lat": 41.0351938,
      "lng": 29.3763353
    },
    {
      "lat": 41.0308201,
      "lng": 29.3819068
    },
    {
      "lat": 41.0243872,
      "lng": 29.3994251
    },
    {
      "lat": 41.0238741,
      "lng": 29.404705
    },
    {
      "lat": 41.0266843,
      "lng": 29.4107624
    },
    {
      "lat": 41.026611,
      "lng": 29.4137748
    },
    {
      "lat": 41.0234342,
      "lng": 29.4197998
    },
    {
      "lat": 41.020306,
      "lng": 29.4306835
    },
    {
      "lat": 41.0153692,
      "lng": 29.4283189
    },
    {
      "lat": 41.0144404,
      "lng": 29.4330481
    },
    {
      "lat": 41.0120207,
      "lng": 29.4347973
    },
    {
      "lat": 41.0086965,
      "lng": 29.4335988
    },
    {
      "lat": 41.0101386,
      "lng": 29.4357691
    },
    {
      "lat": 41.0094297,
      "lng": 29.4381013
    },
    {
      "lat": 41.0025853,
      "lng": 29.434441
    },
    {
      "lat": 40.999774,
      "lng": 29.4398181
    },
    {
      "lat": 40.9964325,
      "lng": 29.4414484
    },
    {
      "lat": 40.9989995,
      "lng": 29.4495465
    },
    {
      "lat": 41.002422,
      "lng": 29.453393
    },
    {
      "lat": 41.009022,
      "lng": 29.4661879
    },
    {
      "lat": 41.0137883,
      "lng": 29.4710467
    },
    {
      "lat": 41.0163852,
      "lng": 29.4758245
    },
    {
      "lat": 41.0180349,
      "lng": 29.4759055
    },
    {
      "lat": 41.0204177,
      "lng": 29.4813312
    },
    {
      "lat": 41.023778,
      "lng": 29.4836391
    },
    {
      "lat": 41.0299788,
      "lng": 29.4836391
    },
    {
      "lat": 41.0354766,
      "lng": 29.4960696
    },
    {
      "lat": 41.034713,
      "lng": 29.4995922
    },
    {
      "lat": 41.0333997,
      "lng": 29.4995113
    },
    {
      "lat": 41.0315471,
      "lng": 29.5017893
    },
    {
      "lat": 41.0262007,
      "lng": 29.499759
    },
    {
      "lat": 41.022518,
      "lng": 29.5008044
    },
    {
      "lat": 41.0199843,
      "lng": 29.4994389
    },
    {
      "lat": 41.017212,
      "lng": 29.4997079
    },
    {
      "lat": 41.0126664,
      "lng": 29.4935886
    },
    {
      "lat": 41.0083022,
      "lng": 29.4929349
    },
    {
      "lat": 41.0004288,
      "lng": 29.5025604
    },
    {
      "lat": 41.0001656,
      "lng": 29.505188
    },
    {
      "lat": 40.995624,
      "lng": 29.5065976
    },
    {
      "lat": 40.9941115,
      "lng": 29.5052565
    },
    {
      "lat": 40.9880709,
      "lng": 29.5064693
    },
    {
      "lat": 40.9866545,
      "lng": 29.5044453
    },
    {
      "lat": 40.9866774,
      "lng": 29.5009289
    },
    {
      "lat": 40.9767704,
      "lng": 29.4897133
    },
    {
      "lat": 40.9749603,
      "lng": 29.4850433
    },
    {
      "lat": 40.9699663,
      "lng": 29.4819374
    },
    {
      "lat": 40.9682769,
      "lng": 29.485014
    },
    {
      "lat": 40.9660795,
      "lng": 29.4851959
    },
    {
      "lat": 40.9620049,
      "lng": 29.4825282
    },
    {
      "lat": 40.9618447,
      "lng": 29.479224
    },
    {
      "lat": 40.9577011,
      "lng": 29.479224
    },
    {
      "lat": 40.9594639,
      "lng": 29.4763138
    },
    {
      "lat": 40.9587832,
      "lng": 29.474752
    },
    {
      "lat": 40.9516608,
      "lng": 29.4699567
    },
    {
      "lat": 40.950964,
      "lng": 29.4632713
    },
    {
      "lat": 40.9547812,
      "lng": 29.4560074
    },
    {
      "lat": 40.9596743,
      "lng": 29.4533954
    },
    {
      "lat": 40.961071,
      "lng": 29.4547329
    },
    {
      "lat": 40.9685356,
      "lng": 29.4548478
    },
    {
      "lat": 40.9707317,
      "lng": 29.4563809
    },
    {
      "lat": 40.9800405,
      "lng": 29.4539863
    },
    {
      "lat": 40.9754561,
      "lng": 29.4463607
    },
    {
      "lat": 40.9728727,
      "lng": 29.4182377
    },
    {
      "lat": 40.9695295,
      "lng": 29.4133865
    },
    {
      "lat": 40.9600886,
      "lng": 29.4067032
    }
  ],
  "Sultanbeyli": [
    {
      "lat": 41.002361,
      "lng": 29.2867837
    },
    {
      "lat": 40.989246,
      "lng": 29.2875031
    },
    {
      "lat": 40.9791249,
      "lng": 29.2900364
    },
    {
      "lat": 40.97703,
      "lng": 29.2893285
    },
    {
      "lat": 40.9760894,
      "lng": 29.2902062
    },
    {
      "lat": 40.9757474,
      "lng": 29.2889887
    },
    {
      "lat": 40.9688849,
      "lng": 29.2935757
    },
    {
      "lat": 40.9641527,
      "lng": 29.3001648
    },
    {
      "lat": 40.9589668,
      "lng": 29.3027668
    },
    {
      "lat": 40.9600343,
      "lng": 29.3108029
    },
    {
      "lat": 40.9590355,
      "lng": 29.3117751
    },
    {
      "lat": 40.9492854,
      "lng": 29.3099644
    },
    {
      "lat": 40.9422824,
      "lng": 29.3024933
    },
    {
      "lat": 40.9380985,
      "lng": 29.2958505
    },
    {
      "lat": 40.9346357,
      "lng": 29.28027
    },
    {
      "lat": 40.9326307,
      "lng": 29.2779169
    },
    {
      "lat": 40.9317408,
      "lng": 29.2735697
    },
    {
      "lat": 40.9334474,
      "lng": 29.2735908
    },
    {
      "lat": 40.9335136,
      "lng": 29.2710654
    },
    {
      "lat": 40.9312889,
      "lng": 29.255294
    },
    {
      "lat": 40.9340912,
      "lng": 29.2523776
    },
    {
      "lat": 40.9458017,
      "lng": 29.249802
    },
    {
      "lat": 40.950513,
      "lng": 29.2464201
    },
    {
      "lat": 40.9521269,
      "lng": 29.2492429
    },
    {
      "lat": 40.9558527,
      "lng": 29.2497706
    },
    {
      "lat": 40.9591002,
      "lng": 29.2478711
    },
    {
      "lat": 40.9611223,
      "lng": 29.2482803
    },
    {
      "lat": 40.9654827,
      "lng": 29.2451109
    },
    {
      "lat": 40.9691547,
      "lng": 29.2449499
    },
    {
      "lat": 40.9763681,
      "lng": 29.2519743
    },
    {
      "lat": 40.990334,
      "lng": 29.2545267
    },
    {
      "lat": 40.9945373,
      "lng": 29.257812
    },
    {
      "lat": 41.0028221,
      "lng": 29.2595315
    },
    {
      "lat": 41.0045154,
      "lng": 29.2611979
    },
    {
      "lat": 41.0029557,
      "lng": 29.2833358
    }
  ],
  "Kartal": [
    {
      "lat": 40.918926,
      "lng": 29.171399
    },
    {
      "lat": 40.9194115,
      "lng": 29.1776755
    },
    {
      "lat": 40.9214034,
      "lng": 29.1832446
    },
    {
      "lat": 40.9211862,
      "lng": 29.1940156
    },
    {
      "lat": 40.9236139,
      "lng": 29.1991279
    },
    {
      "lat": 40.9210258,
      "lng": 29.1997536
    },
    {
      "lat": 40.9224951,
      "lng": 29.2040618
    },
    {
      "lat": 40.9240135,
      "lng": 29.2057777
    },
    {
      "lat": 40.932653,
      "lng": 29.2073551
    },
    {
      "lat": 40.9405245,
      "lng": 29.2114579
    },
    {
      "lat": 40.9509564,
      "lng": 29.2210986
    },
    {
      "lat": 40.9521897,
      "lng": 29.2256421
    },
    {
      "lat": 40.9484631,
      "lng": 29.2300792
    },
    {
      "lat": 40.9490185,
      "lng": 29.2420408
    },
    {
      "lat": 40.950513,
      "lng": 29.2464201
    },
    {
      "lat": 40.9458017,
      "lng": 29.249802
    },
    {
      "lat": 40.9340912,
      "lng": 29.2523776
    },
    {
      "lat": 40.9312889,
      "lng": 29.255294
    },
    {
      "lat": 40.9222886,
      "lng": 29.2496447
    },
    {
      "lat": 40.9195526,
      "lng": 29.2429545
    },
    {
      "lat": 40.9149492,
      "lng": 29.245137
    },
    {
      "lat": 40.9138857,
      "lng": 29.2435189
    },
    {
      "lat": 40.9115987,
      "lng": 29.2458599
    },
    {
      "lat": 40.9062045,
      "lng": 29.2454146
    },
    {
      "lat": 40.9043511,
      "lng": 29.2469057
    },
    {
      "lat": 40.900784,
      "lng": 29.24666
    },
    {
      "lat": 40.8982564,
      "lng": 29.2429389
    },
    {
      "lat": 40.8987584,
      "lng": 29.2376929
    },
    {
      "lat": 40.8962063,
      "lng": 29.2370812
    },
    {
      "lat": 40.8923154,
      "lng": 29.2322463
    },
    {
      "lat": 40.8973735,
      "lng": 29.2245418
    },
    {
      "lat": 40.8941941,
      "lng": 29.2231272
    },
    {
      "lat": 40.8896141,
      "lng": 29.2233184
    },
    {
      "lat": 40.8900572,
      "lng": 29.2187098
    },
    {
      "lat": 40.886657,
      "lng": 29.2187358
    },
    {
      "lat": 40.8867088,
      "lng": 29.2173577
    },
    {
      "lat": 40.8847345,
      "lng": 29.2189055
    },
    {
      "lat": 40.8807444,
      "lng": 29.2179029
    },
    {
      "lat": 40.8781452,
      "lng": 29.2154413
    },
    {
      "lat": 40.8820323,
      "lng": 29.2060614
    },
    {
      "lat": 40.8813255,
      "lng": 29.2067917
    },
    {
      "lat": 40.881135,
      "lng": 29.2056813
    },
    {
      "lat": 40.8825223,
      "lng": 29.2056971
    },
    {
      "lat": 40.883273,
      "lng": 29.203694
    },
    {
      "lat": 40.8833874,
      "lng": 29.198073
    },
    {
      "lat": 40.8869955,
      "lng": 29.1883241
    },
    {
      "lat": 40.8853341,
      "lng": 29.1845117
    },
    {
      "lat": 40.8856849,
      "lng": 29.1793876
    },
    {
      "lat": 40.8904212,
      "lng": 29.174152
    },
    {
      "lat": 40.8963935,
      "lng": 29.1636799
    },
    {
      "lat": 40.901531,
      "lng": 29.1517659
    },
    {
      "lat": 40.901431,
      "lng": 29.1475867
    },
    {
      "lat": 40.9004413,
      "lng": 29.1481306
    },
    {
      "lat": 40.9016536,
      "lng": 29.1441637
    },
    {
      "lat": 40.906671,
      "lng": 29.138277
    },
    {
      "lat": 40.907832,
      "lng": 29.1398642
    },
    {
      "lat": 40.9114207,
      "lng": 29.1393547
    },
    {
      "lat": 40.9134772,
      "lng": 29.1426123
    },
    {
      "lat": 40.9141181,
      "lng": 29.1474681
    },
    {
      "lat": 40.9096912,
      "lng": 29.151072
    },
    {
      "lat": 40.9131961,
      "lng": 29.1593539
    },
    {
      "lat": 40.9136698,
      "lng": 29.1569745
    },
    {
      "lat": 40.9187525,
      "lng": 29.1712059
    }
  ],
  "Sancaktepe": [
    {
      "lat": 40.9734314,
      "lng": 29.2136023
    },
    {
      "lat": 40.975893,
      "lng": 29.2122601
    },
    {
      "lat": 40.9736449,
      "lng": 29.2052489
    },
    {
      "lat": 40.9751677,
      "lng": 29.2060965
    },
    {
      "lat": 40.9761883,
      "lng": 29.2025936
    },
    {
      "lat": 40.9743293,
      "lng": 29.199391
    },
    {
      "lat": 40.9800844,
      "lng": 29.1991764
    },
    {
      "lat": 40.9813017,
      "lng": 29.198035
    },
    {
      "lat": 40.9831703,
      "lng": 29.2035055
    },
    {
      "lat": 40.9889727,
      "lng": 29.1926187
    },
    {
      "lat": 40.9924676,
      "lng": 29.1927683
    },
    {
      "lat": 40.9925862,
      "lng": 29.1911406
    },
    {
      "lat": 40.9967049,
      "lng": 29.1929421
    },
    {
      "lat": 41.0060035,
      "lng": 29.189307
    },
    {
      "lat": 41.0088438,
      "lng": 29.1853685
    },
    {
      "lat": 41.0114265,
      "lng": 29.1947035
    },
    {
      "lat": 41.0132983,
      "lng": 29.1939505
    },
    {
      "lat": 41.0138415,
      "lng": 29.1908401
    },
    {
      "lat": 41.014242,
      "lng": 29.1997453
    },
    {
      "lat": 41.01296,
      "lng": 29.2052588
    },
    {
      "lat": 41.0159165,
      "lng": 29.2135825
    },
    {
      "lat": 41.0169014,
      "lng": 29.2352744
    },
    {
      "lat": 41.0218908,
      "lng": 29.2386893
    },
    {
      "lat": 41.0217891,
      "lng": 29.2460075
    },
    {
      "lat": 41.0246278,
      "lng": 29.246127
    },
    {
      "lat": 41.0234435,
      "lng": 29.246335
    },
    {
      "lat": 41.0235487,
      "lng": 29.2491031
    },
    {
      "lat": 41.0253537,
      "lng": 29.2514741
    },
    {
      "lat": 41.0280106,
      "lng": 29.2501587
    },
    {
      "lat": 41.0277521,
      "lng": 29.2592322
    },
    {
      "lat": 41.0297942,
      "lng": 29.2655345
    },
    {
      "lat": 41.0371592,
      "lng": 29.2727873
    },
    {
      "lat": 41.0423455,
      "lng": 29.2744952
    },
    {
      "lat": 41.0448877,
      "lng": 29.2814968
    },
    {
      "lat": 41.0505088,
      "lng": 29.2848177
    },
    {
      "lat": 41.0527344,
      "lng": 29.2902669
    },
    {
      "lat": 41.0478353,
      "lng": 29.300071
    },
    {
      "lat": 41.0495171,
      "lng": 29.3025299
    },
    {
      "lat": 41.0486392,
      "lng": 29.3120848
    },
    {
      "lat": 41.0508521,
      "lng": 29.3220762
    },
    {
      "lat": 41.0504132,
      "lng": 29.3264656
    },
    {
      "lat": 41.0485112,
      "lng": 29.3298123
    },
    {
      "lat": 41.0479526,
      "lng": 29.3465712
    },
    {
      "lat": 41.0428624,
      "lng": 29.3482907
    },
    {
      "lat": 41.0411344,
      "lng": 29.3474246
    },
    {
      "lat": 41.041871,
      "lng": 29.3505613
    },
    {
      "lat": 41.0392308,
      "lng": 29.359871
    },
    {
      "lat": 41.0342545,
      "lng": 29.3592043
    },
    {
      "lat": 41.0275045,
      "lng": 29.3637202
    },
    {
      "lat": 41.0258011,
      "lng": 29.3616295
    },
    {
      "lat": 41.0247285,
      "lng": 29.3537685
    },
    {
      "lat": 41.0158953,
      "lng": 29.3425625
    },
    {
      "lat": 41.0161477,
      "lng": 29.3224919
    },
    {
      "lat": 41.0146257,
      "lng": 29.3025311
    },
    {
      "lat": 41.0155346,
      "lng": 29.2957515
    },
    {
      "lat": 41.0139472,
      "lng": 29.2945672
    },
    {
      "lat": 41.0112114,
      "lng": 29.295218
    },
    {
      "lat": 41.0064296,
      "lng": 29.2887678
    },
    {
      "lat": 41.002361,
      "lng": 29.2867837
    },
    {
      "lat": 41.0045154,
      "lng": 29.2611979
    },
    {
      "lat": 41.0028221,
      "lng": 29.2595315
    },
    {
      "lat": 40.9945373,
      "lng": 29.257812
    },
    {
      "lat": 40.990334,
      "lng": 29.2545267
    },
    {
      "lat": 40.9763681,
      "lng": 29.2519743
    },
    {
      "lat": 40.9691547,
      "lng": 29.2449499
    },
    {
      "lat": 40.9654827,
      "lng": 29.2451109
    },
    {
      "lat": 40.9611223,
      "lng": 29.2482803
    },
    {
      "lat": 40.9591002,
      "lng": 29.2478711
    },
    {
      "lat": 40.9558527,
      "lng": 29.2497706
    },
    {
      "lat": 40.9521269,
      "lng": 29.2492429
    },
    {
      "lat": 40.950513,
      "lng": 29.2464201
    },
    {
      "lat": 40.9490185,
      "lng": 29.2420408
    },
    {
      "lat": 40.9484631,
      "lng": 29.2300792
    },
    {
      "lat": 40.9521897,
      "lng": 29.2256421
    },
    {
      "lat": 40.9509564,
      "lng": 29.2210986
    },
    {
      "lat": 40.9460384,
      "lng": 29.2163078
    },
    {
      "lat": 40.9531286,
      "lng": 29.2145618
    },
    {
      "lat": 40.9609341,
      "lng": 29.2069683
    },
    {
      "lat": 40.9733198,
      "lng": 29.2134739
    }
  ],
  "Çekmeköy": [
    {
      "lat": 41.0938163,
      "lng": 29.3991356
    },
    {
      "lat": 41.0931696,
      "lng": 29.3934588
    },
    {
      "lat": 41.0896374,
      "lng": 29.3901583
    },
    {
      "lat": 41.0869259,
      "lng": 29.3934588
    },
    {
      "lat": 41.085906,
      "lng": 29.3994327
    },
    {
      "lat": 41.0824481,
      "lng": 29.3996307
    },
    {
      "lat": 41.0813926,
      "lng": 29.3944793
    },
    {
      "lat": 41.0779947,
      "lng": 29.394911
    },
    {
      "lat": 41.0735411,
      "lng": 29.3878479
    },
    {
      "lat": 41.0719736,
      "lng": 29.3903563
    },
    {
      "lat": 41.0710778,
      "lng": 29.3899602
    },
    {
      "lat": 41.0690872,
      "lng": 29.3850755
    },
    {
      "lat": 41.0664614,
      "lng": 29.3827813
    },
    {
      "lat": 41.0635062,
      "lng": 29.3821983
    },
    {
      "lat": 41.0576933,
      "lng": 29.3743594
    },
    {
      "lat": 41.0570582,
      "lng": 29.370116
    },
    {
      "lat": 41.0598179,
      "lng": 29.363769
    },
    {
      "lat": 41.0582458,
      "lng": 29.3614845
    },
    {
      "lat": 41.0521499,
      "lng": 29.3587538
    },
    {
      "lat": 41.0492855,
      "lng": 29.3599455
    },
    {
      "lat": 41.0468141,
      "lng": 29.3638928
    },
    {
      "lat": 41.0442864,
      "lng": 29.3646376
    },
    {
      "lat": 41.0423204,
      "lng": 29.3613605
    },
    {
      "lat": 41.0392308,
      "lng": 29.359871
    },
    {
      "lat": 41.041871,
      "lng": 29.3505613
    },
    {
      "lat": 41.0411344,
      "lng": 29.3474246
    },
    {
      "lat": 41.0428624,
      "lng": 29.3482907
    },
    {
      "lat": 41.0479526,
      "lng": 29.3465712
    },
    {
      "lat": 41.0485112,
      "lng": 29.3298123
    },
    {
      "lat": 41.0504132,
      "lng": 29.3264656
    },
    {
      "lat": 41.0508521,
      "lng": 29.3220762
    },
    {
      "lat": 41.0486392,
      "lng": 29.3120848
    },
    {
      "lat": 41.0495171,
      "lng": 29.3025299
    },
    {
      "lat": 41.0478353,
      "lng": 29.300071
    },
    {
      "lat": 41.0527344,
      "lng": 29.2902669
    },
    {
      "lat": 41.0505088,
      "lng": 29.2848177
    },
    {
      "lat": 41.0448877,
      "lng": 29.2814968
    },
    {
      "lat": 41.0423455,
      "lng": 29.2744952
    },
    {
      "lat": 41.0363607,
      "lng": 29.2722073
    },
    {
      "lat": 41.0291699,
      "lng": 29.264471
    },
    {
      "lat": 41.0277521,
      "lng": 29.2592322
    },
    {
      "lat": 41.0280106,
      "lng": 29.2501587
    },
    {
      "lat": 41.0253537,
      "lng": 29.2514741
    },
    {
      "lat": 41.0235487,
      "lng": 29.2491031
    },
    {
      "lat": 41.0234435,
      "lng": 29.246335
    },
    {
      "lat": 41.0246278,
      "lng": 29.246127
    },
    {
      "lat": 41.0217891,
      "lng": 29.2460075
    },
    {
      "lat": 41.0218908,
      "lng": 29.2386893
    },
    {
      "lat": 41.0169014,
      "lng": 29.2352744
    },
    {
      "lat": 41.0159165,
      "lng": 29.2135825
    },
    {
      "lat": 41.012955,
      "lng": 29.2045164
    },
    {
      "lat": 41.014242,
      "lng": 29.1997453
    },
    {
      "lat": 41.0148105,
      "lng": 29.1840831
    },
    {
      "lat": 41.021732,
      "lng": 29.1794235
    },
    {
      "lat": 41.0305018,
      "lng": 29.1705249
    },
    {
      "lat": 41.0349835,
      "lng": 29.1612352
    },
    {
      "lat": 41.0367286,
      "lng": 29.1541195
    },
    {
      "lat": 41.0367501,
      "lng": 29.1464093
    },
    {
      "lat": 41.034246,
      "lng": 29.1403828
    },
    {
      "lat": 41.0349612,
      "lng": 29.1392149
    },
    {
      "lat": 41.0380943,
      "lng": 29.139501
    },
    {
      "lat": 41.0405026,
      "lng": 29.137882
    },
    {
      "lat": 41.0431674,
      "lng": 29.141238
    },
    {
      "lat": 41.047478,
      "lng": 29.1420125
    },
    {
      "lat": 41.0473845,
      "lng": 29.147852
    },
    {
      "lat": 41.0491718,
      "lng": 29.148487
    },
    {
      "lat": 41.0494404,
      "lng": 29.1545743
    },
    {
      "lat": 41.0526165,
      "lng": 29.1609578
    },
    {
      "lat": 41.0540235,
      "lng": 29.1674364
    },
    {
      "lat": 41.0561436,
      "lng": 29.168382
    },
    {
      "lat": 41.0541401,
      "lng": 29.1708694
    },
    {
      "lat": 41.0549237,
      "lng": 29.1913457
    },
    {
      "lat": 41.0535599,
      "lng": 29.1969474
    },
    {
      "lat": 41.0549237,
      "lng": 29.2014927
    },
    {
      "lat": 41.0561523,
      "lng": 29.2019023
    },
    {
      "lat": 41.0564781,
      "lng": 29.207888
    },
    {
      "lat": 41.0587953,
      "lng": 29.2099046
    },
    {
      "lat": 41.0649135,
      "lng": 29.2048151
    },
    {
      "lat": 41.0670252,
      "lng": 29.2052313
    },
    {
      "lat": 41.073372,
      "lng": 29.2020143
    },
    {
      "lat": 41.0764124,
      "lng": 29.2039349
    },
    {
      "lat": 41.0796578,
      "lng": 29.2035508
    },
    {
      "lat": 41.0881022,
      "lng": 29.2082562
    },
    {
      "lat": 41.0905027,
      "lng": 29.207744
    },
    {
      "lat": 41.0897186,
      "lng": 29.2092965
    },
    {
      "lat": 41.0916486,
      "lng": 29.2105448
    },
    {
      "lat": 41.0908374,
      "lng": 29.2131755
    },
    {
      "lat": 41.0925324,
      "lng": 29.2133739
    },
    {
      "lat": 41.0925698,
      "lng": 29.2163506
    },
    {
      "lat": 41.0967698,
      "lng": 29.2224033
    },
    {
      "lat": 41.1043715,
      "lng": 29.2219568
    },
    {
      "lat": 41.1069135,
      "lng": 29.229845
    },
    {
      "lat": 41.1099662,
      "lng": 29.2322099
    },
    {
      "lat": 41.1102154,
      "lng": 29.2338801
    },
    {
      "lat": 41.1074991,
      "lng": 29.2336652
    },
    {
      "lat": 41.1078729,
      "lng": 29.2349881
    },
    {
      "lat": 41.105007,
      "lng": 29.2342936
    },
    {
      "lat": 41.1038232,
      "lng": 29.237386
    },
    {
      "lat": 41.1023029,
      "lng": 29.2380641
    },
    {
      "lat": 41.1042842,
      "lng": 29.2424464
    },
    {
      "lat": 41.10244,
      "lng": 29.2445632
    },
    {
      "lat": 41.105493,
      "lng": 29.2492102
    },
    {
      "lat": 41.1078729,
      "lng": 29.2501197
    },
    {
      "lat": 41.1110129,
      "lng": 29.2489621
    },
    {
      "lat": 41.1119224,
      "lng": 29.2529311
    },
    {
      "lat": 41.1133677,
      "lng": 29.2532949
    },
    {
      "lat": 41.114506,
      "lng": 29.2516742
    },
    {
      "lat": 41.116029,
      "lng": 29.252849
    },
    {
      "lat": 41.1159253,
      "lng": 29.2567439
    },
    {
      "lat": 41.1187639,
      "lng": 29.2597285
    },
    {
      "lat": 41.1162124,
      "lng": 29.2627555
    },
    {
      "lat": 41.1199519,
      "lng": 29.2739532
    },
    {
      "lat": 41.1217618,
      "lng": 29.2756996
    },
    {
      "lat": 41.1206217,
      "lng": 29.2809386
    },
    {
      "lat": 41.1256923,
      "lng": 29.2820658
    },
    {
      "lat": 41.128393,
      "lng": 29.2850954
    },
    {
      "lat": 41.1317013,
      "lng": 29.284037
    },
    {
      "lat": 41.1325384,
      "lng": 29.2852012
    },
    {
      "lat": 41.1294592,
      "lng": 29.2919881
    },
    {
      "lat": 41.128662,
      "lng": 29.298603
    },
    {
      "lat": 41.1259714,
      "lng": 29.3029689
    },
    {
      "lat": 41.1256724,
      "lng": 29.312071
    },
    {
      "lat": 41.1279246,
      "lng": 29.3141084
    },
    {
      "lat": 41.129818,
      "lng": 29.3197178
    },
    {
      "lat": 41.1258717,
      "lng": 29.3278277
    },
    {
      "lat": 41.127023,
      "lng": 29.3379791
    },
    {
      "lat": 41.1292131,
      "lng": 29.341411
    },
    {
      "lat": 41.1296081,
      "lng": 29.3464159
    },
    {
      "lat": 41.12889,
      "lng": 29.3508012
    },
    {
      "lat": 41.1265662,
      "lng": 29.3499016
    },
    {
      "lat": 41.1249979,
      "lng": 29.3526347
    },
    {
      "lat": 41.1253735,
      "lng": 29.3617475
    },
    {
      "lat": 41.1226844,
      "lng": 29.3669016
    },
    {
      "lat": 41.125835,
      "lng": 29.3728161
    },
    {
      "lat": 41.1210614,
      "lng": 29.3801036
    },
    {
      "lat": 41.1089508,
      "lng": 29.3824694
    },
    {
      "lat": 41.1061814,
      "lng": 29.3891866
    },
    {
      "lat": 41.1029344,
      "lng": 29.3915946
    },
    {
      "lat": 41.0999943,
      "lng": 29.4013733
    },
    {
      "lat": 41.0963763,
      "lng": 29.4020295
    },
    {
      "lat": 41.0942641,
      "lng": 29.4003898
    }
  ],
  "Maltepe": [
    {
      "lat": 40.9606479,
      "lng": 29.1158493
    },
    {
      "lat": 40.9677677,
      "lng": 29.1224607
    },
    {
      "lat": 40.9706066,
      "lng": 29.1233188
    },
    {
      "lat": 40.9730272,
      "lng": 29.127122
    },
    {
      "lat": 40.9741048,
      "lng": 29.1374444
    },
    {
      "lat": 40.9724462,
      "lng": 29.1496003
    },
    {
      "lat": 40.9741862,
      "lng": 29.1538801
    },
    {
      "lat": 40.9791139,
      "lng": 29.157476
    },
    {
      "lat": 40.9807639,
      "lng": 29.1623025
    },
    {
      "lat": 40.9782221,
      "lng": 29.1716205
    },
    {
      "lat": 40.976102,
      "lng": 29.1734453
    },
    {
      "lat": 40.9771897,
      "lng": 29.1778557
    },
    {
      "lat": 40.9745058,
      "lng": 29.17959
    },
    {
      "lat": 40.975313,
      "lng": 29.1843671
    },
    {
      "lat": 40.9781584,
      "lng": 29.1888352
    },
    {
      "lat": 40.9813017,
      "lng": 29.198035
    },
    {
      "lat": 40.9800844,
      "lng": 29.1991764
    },
    {
      "lat": 40.9743293,
      "lng": 29.199391
    },
    {
      "lat": 40.9761883,
      "lng": 29.2025936
    },
    {
      "lat": 40.9751677,
      "lng": 29.2060965
    },
    {
      "lat": 40.9736449,
      "lng": 29.2052489
    },
    {
      "lat": 40.975893,
      "lng": 29.2122601
    },
    {
      "lat": 40.9741909,
      "lng": 29.214046
    },
    {
      "lat": 40.9609341,
      "lng": 29.2069683
    },
    {
      "lat": 40.9531286,
      "lng": 29.2145618
    },
    {
      "lat": 40.9460384,
      "lng": 29.2163078
    },
    {
      "lat": 40.9371724,
      "lng": 29.2093636
    },
    {
      "lat": 40.9312459,
      "lng": 29.2069002
    },
    {
      "lat": 40.9240135,
      "lng": 29.2057777
    },
    {
      "lat": 40.9224951,
      "lng": 29.2040618
    },
    {
      "lat": 40.9210258,
      "lng": 29.1997536
    },
    {
      "lat": 40.9236139,
      "lng": 29.1991279
    },
    {
      "lat": 40.9211862,
      "lng": 29.1940156
    },
    {
      "lat": 40.9214034,
      "lng": 29.1832446
    },
    {
      "lat": 40.9193605,
      "lng": 29.1774315
    },
    {
      "lat": 40.9192248,
      "lng": 29.1718217
    },
    {
      "lat": 40.9136698,
      "lng": 29.1569745
    },
    {
      "lat": 40.9131961,
      "lng": 29.1593539
    },
    {
      "lat": 40.9096912,
      "lng": 29.151072
    },
    {
      "lat": 40.9141181,
      "lng": 29.1474681
    },
    {
      "lat": 40.9135508,
      "lng": 29.1428545
    },
    {
      "lat": 40.9114207,
      "lng": 29.1393547
    },
    {
      "lat": 40.907832,
      "lng": 29.1398642
    },
    {
      "lat": 40.906671,
      "lng": 29.138277
    },
    {
      "lat": 40.912092,
      "lng": 29.1319914
    },
    {
      "lat": 40.9190219,
      "lng": 29.12795
    },
    {
      "lat": 40.918932,
      "lng": 29.1226092
    },
    {
      "lat": 40.9224474,
      "lng": 29.1192871
    },
    {
      "lat": 40.9242771,
      "lng": 29.1226858
    },
    {
      "lat": 40.9225383,
      "lng": 29.1192281
    },
    {
      "lat": 40.9288022,
      "lng": 29.1136835
    },
    {
      "lat": 40.9322651,
      "lng": 29.11447
    },
    {
      "lat": 40.9333423,
      "lng": 29.1163459
    },
    {
      "lat": 40.9301087,
      "lng": 29.112425
    },
    {
      "lat": 40.9315643,
      "lng": 29.1132407
    },
    {
      "lat": 40.9390534,
      "lng": 29.1066666
    },
    {
      "lat": 40.9426079,
      "lng": 29.1072369
    },
    {
      "lat": 40.9439792,
      "lng": 29.1031176
    },
    {
      "lat": 40.939234,
      "lng": 29.1019277
    },
    {
      "lat": 40.9442668,
      "lng": 29.1028249
    },
    {
      "lat": 40.952004,
      "lng": 29.0948141
    },
    {
      "lat": 40.9562626,
      "lng": 29.1011504
    },
    {
      "lat": 40.9605618,
      "lng": 29.1155566
    }
  ],
  "Kadıköy": [
    {
      "lat": 41.0028001,
      "lng": 29.0280756
    },
    {
      "lat": 41.0047044,
      "lng": 29.0279177
    },
    {
      "lat": 41.0123133,
      "lng": 29.0371437
    },
    {
      "lat": 41.0097094,
      "lng": 29.0431699
    },
    {
      "lat": 41.0101508,
      "lng": 29.0471574
    },
    {
      "lat": 41.0073332,
      "lng": 29.046406
    },
    {
      "lat": 41.0035044,
      "lng": 29.0479982
    },
    {
      "lat": 41.0015473,
      "lng": 29.0471844
    },
    {
      "lat": 40.9883971,
      "lng": 29.0843092
    },
    {
      "lat": 40.9835982,
      "lng": 29.0926035
    },
    {
      "lat": 40.9786864,
      "lng": 29.0970859
    },
    {
      "lat": 40.9667737,
      "lng": 29.1038393
    },
    {
      "lat": 40.9591081,
      "lng": 29.1113172
    },
    {
      "lat": 40.9562626,
      "lng": 29.1011504
    },
    {
      "lat": 40.9514506,
      "lng": 29.0941831
    },
    {
      "lat": 40.9524198,
      "lng": 29.0935774
    },
    {
      "lat": 40.9513392,
      "lng": 29.0905122
    },
    {
      "lat": 40.9499656,
      "lng": 29.0944763
    },
    {
      "lat": 40.9515854,
      "lng": 29.0888455
    },
    {
      "lat": 40.9523013,
      "lng": 29.0894779
    },
    {
      "lat": 40.954606,
      "lng": 29.087152
    },
    {
      "lat": 40.954404,
      "lng": 29.083894
    },
    {
      "lat": 40.953097,
      "lng": 29.0845979
    },
    {
      "lat": 40.953331,
      "lng": 29.0815646
    },
    {
      "lat": 40.9568537,
      "lng": 29.076706
    },
    {
      "lat": 40.9576264,
      "lng": 29.0723719
    },
    {
      "lat": 40.9587437,
      "lng": 29.0704035
    },
    {
      "lat": 40.9599823,
      "lng": 29.0710664
    },
    {
      "lat": 40.9626946,
      "lng": 29.068267
    },
    {
      "lat": 40.9620412,
      "lng": 29.0624433
    },
    {
      "lat": 40.9631233,
      "lng": 29.057713
    },
    {
      "lat": 40.9640059,
      "lng": 29.0583477
    },
    {
      "lat": 40.9645704,
      "lng": 29.0567208
    },
    {
      "lat": 40.9637108,
      "lng": 29.0565208
    },
    {
      "lat": 40.9673862,
      "lng": 29.0534466
    },
    {
      "lat": 40.969206,
      "lng": 29.0487679
    },
    {
      "lat": 40.9695669,
      "lng": 29.0454261
    },
    {
      "lat": 40.9671213,
      "lng": 29.0443951
    },
    {
      "lat": 40.9656082,
      "lng": 29.0418253
    },
    {
      "lat": 40.9688528,
      "lng": 29.0375274
    },
    {
      "lat": 40.9664457,
      "lng": 29.034466
    },
    {
      "lat": 40.9667588,
      "lng": 29.0322368
    },
    {
      "lat": 40.9684186,
      "lng": 29.0315445
    },
    {
      "lat": 40.9703438,
      "lng": 29.032102
    },
    {
      "lat": 40.9705042,
      "lng": 29.03354
    },
    {
      "lat": 40.9738673,
      "lng": 29.0337097
    },
    {
      "lat": 40.9740318,
      "lng": 29.0345364
    },
    {
      "lat": 40.9710125,
      "lng": 29.03394
    },
    {
      "lat": 40.9695759,
      "lng": 29.0365847
    },
    {
      "lat": 40.9709443,
      "lng": 29.038295
    },
    {
      "lat": 40.9742997,
      "lng": 29.0370588
    },
    {
      "lat": 40.973844,
      "lng": 29.0352416
    },
    {
      "lat": 40.9764643,
      "lng": 29.0346921
    },
    {
      "lat": 40.9770312,
      "lng": 29.0355289
    },
    {
      "lat": 40.97421,
      "lng": 29.0361726
    },
    {
      "lat": 40.9753867,
      "lng": 29.0396387
    },
    {
      "lat": 40.9759205,
      "lng": 29.0379648
    },
    {
      "lat": 40.9762895,
      "lng": 29.0394047
    },
    {
      "lat": 40.9777421,
      "lng": 29.0387687
    },
    {
      "lat": 40.9769565,
      "lng": 29.0360862
    },
    {
      "lat": 40.9787691,
      "lng": 29.0380801
    },
    {
      "lat": 40.9822174,
      "lng": 29.033681
    },
    {
      "lat": 40.9796896,
      "lng": 29.0294809
    },
    {
      "lat": 40.9797801,
      "lng": 29.0248999
    },
    {
      "lat": 40.9788497,
      "lng": 29.0250836
    },
    {
      "lat": 40.9797303,
      "lng": 29.0248158
    },
    {
      "lat": 40.9782847,
      "lng": 29.0222146
    },
    {
      "lat": 40.9811495,
      "lng": 29.0198493
    },
    {
      "lat": 40.9852743,
      "lng": 29.020198
    },
    {
      "lat": 40.9925454,
      "lng": 29.0148443
    },
    {
      "lat": 40.9911,
      "lng": 29.0203633
    },
    {
      "lat": 40.9935936,
      "lng": 29.0240825
    },
    {
      "lat": 40.9959869,
      "lng": 29.0226099
    },
    {
      "lat": 40.9961371,
      "lng": 29.0175343
    },
    {
      "lat": 40.9970247,
      "lng": 29.0190656
    },
    {
      "lat": 41.0002356,
      "lng": 29.0157612
    },
    {
      "lat": 41.0012922,
      "lng": 29.0176451
    },
    {
      "lat": 40.9984092,
      "lng": 29.0214836
    },
    {
      "lat": 41.0024075,
      "lng": 29.0273827
    }
  ],
  "Ataşehir": [
    {
      "lat": 40.9649354,
      "lng": 29.1191814
    },
    {
      "lat": 40.959907,
      "lng": 29.1144848
    },
    {
      "lat": 40.9591081,
      "lng": 29.1113172
    },
    {
      "lat": 40.9601085,
      "lng": 29.1100873
    },
    {
      "lat": 40.9667737,
      "lng": 29.1038393
    },
    {
      "lat": 40.9786864,
      "lng": 29.0970859
    },
    {
      "lat": 40.9835982,
      "lng": 29.0926035
    },
    {
      "lat": 40.9874224,
      "lng": 29.086569
    },
    {
      "lat": 40.9924444,
      "lng": 29.0732826
    },
    {
      "lat": 40.9967136,
      "lng": 29.0740329
    },
    {
      "lat": 41.0055781,
      "lng": 29.0725899
    },
    {
      "lat": 41.0088827,
      "lng": 29.08346
    },
    {
      "lat": 41.0093909,
      "lng": 29.0904171
    },
    {
      "lat": 41.0070267,
      "lng": 29.0975132
    },
    {
      "lat": 40.9998463,
      "lng": 29.1070552
    },
    {
      "lat": 40.9963609,
      "lng": 29.1141017
    },
    {
      "lat": 40.9956919,
      "lng": 29.1206268
    },
    {
      "lat": 40.9970323,
      "lng": 29.1351803
    },
    {
      "lat": 40.9941083,
      "lng": 29.165479
    },
    {
      "lat": 40.9908607,
      "lng": 29.1773534
    },
    {
      "lat": 40.9895241,
      "lng": 29.1914708
    },
    {
      "lat": 40.9831703,
      "lng": 29.2035055
    },
    {
      "lat": 40.9781584,
      "lng": 29.1888352
    },
    {
      "lat": 40.975313,
      "lng": 29.1843671
    },
    {
      "lat": 40.9745058,
      "lng": 29.17959
    },
    {
      "lat": 40.9771897,
      "lng": 29.1778557
    },
    {
      "lat": 40.976102,
      "lng": 29.1734453
    },
    {
      "lat": 40.9782221,
      "lng": 29.1716205
    },
    {
      "lat": 40.9807639,
      "lng": 29.1623025
    },
    {
      "lat": 40.9791139,
      "lng": 29.157476
    },
    {
      "lat": 40.9741862,
      "lng": 29.1538801
    },
    {
      "lat": 40.9724462,
      "lng": 29.1496003
    },
    {
      "lat": 40.9741048,
      "lng": 29.1374444
    },
    {
      "lat": 40.9727992,
      "lng": 29.1262307
    },
    {
      "lat": 40.9650781,
      "lng": 29.1192614
    }
  ],
  "Üsküdar": [
    {
      "lat": 41.0647928,
      "lng": 29.0817431
    },
    {
      "lat": 41.0616317,
      "lng": 29.0854227
    },
    {
      "lat": 41.0562971,
      "lng": 29.083224
    },
    {
      "lat": 41.0550053,
      "lng": 29.0868437
    },
    {
      "lat": 41.0524611,
      "lng": 29.0887062
    },
    {
      "lat": 41.0436881,
      "lng": 29.0896928
    },
    {
      "lat": 41.0403981,
      "lng": 29.0917005
    },
    {
      "lat": 41.037177,
      "lng": 29.0903898
    },
    {
      "lat": 41.0353091,
      "lng": 29.0879541
    },
    {
      "lat": 41.0317482,
      "lng": 29.0869393
    },
    {
      "lat": 41.02943,
      "lng": 29.0803543
    },
    {
      "lat": 41.0270281,
      "lng": 29.0813916
    },
    {
      "lat": 41.0247094,
      "lng": 29.0845963
    },
    {
      "lat": 41.0241,
      "lng": 29.0831045
    },
    {
      "lat": 41.0211179,
      "lng": 29.083213
    },
    {
      "lat": 41.01194,
      "lng": 29.0881391
    },
    {
      "lat": 41.0119355,
      "lng": 29.0891581
    },
    {
      "lat": 41.0094753,
      "lng": 29.0894421
    },
    {
      "lat": 41.0055781,
      "lng": 29.0725899
    },
    {
      "lat": 40.9967136,
      "lng": 29.0740329
    },
    {
      "lat": 40.9924444,
      "lng": 29.0732826
    },
    {
      "lat": 41.0015473,
      "lng": 29.0471844
    },
    {
      "lat": 41.0035044,
      "lng": 29.0479982
    },
    {
      "lat": 41.0073332,
      "lng": 29.046406
    },
    {
      "lat": 41.0101508,
      "lng": 29.0471574
    },
    {
      "lat": 41.0097094,
      "lng": 29.0431699
    },
    {
      "lat": 41.0123133,
      "lng": 29.0371437
    },
    {
      "lat": 41.0047044,
      "lng": 29.0279177
    },
    {
      "lat": 41.0028001,
      "lng": 29.0280756
    },
    {
      "lat": 40.9985299,
      "lng": 29.0218033
    },
    {
      "lat": 41.0012922,
      "lng": 29.0176451
    },
    {
      "lat": 41.0002356,
      "lng": 29.0157612
    },
    {
      "lat": 41.0008972,
      "lng": 29.0115514
    },
    {
      "lat": 41.0026696,
      "lng": 29.0103433
    },
    {
      "lat": 41.0025344,
      "lng": 29.0133872
    },
    {
      "lat": 41.0044517,
      "lng": 29.01244
    },
    {
      "lat": 41.0048587,
      "lng": 29.0083587
    },
    {
      "lat": 41.0073035,
      "lng": 29.0066612
    },
    {
      "lat": 41.0072237,
      "lng": 29.0103569
    },
    {
      "lat": 41.0109525,
      "lng": 29.0068601
    },
    {
      "lat": 41.0092283,
      "lng": 29.009829
    },
    {
      "lat": 41.0109117,
      "lng": 29.008896
    },
    {
      "lat": 41.0123251,
      "lng": 29.0110146
    },
    {
      "lat": 41.0138767,
      "lng": 29.0094428
    },
    {
      "lat": 41.0129903,
      "lng": 29.0111505
    },
    {
      "lat": 41.0223412,
      "lng": 29.0063094
    },
    {
      "lat": 41.0259551,
      "lng": 29.0095189
    },
    {
      "lat": 41.0261064,
      "lng": 29.0131857
    },
    {
      "lat": 41.0382731,
      "lng": 29.0314279
    },
    {
      "lat": 41.0481435,
      "lng": 29.0519987
    },
    {
      "lat": 41.0539883,
      "lng": 29.0516297
    },
    {
      "lat": 41.0574639,
      "lng": 29.0532776
    },
    {
      "lat": 41.0615024,
      "lng": 29.0524193
    },
    {
      "lat": 41.0664207,
      "lng": 29.0569597
    },
    {
      "lat": 41.0742115,
      "lng": 29.0558182
    },
    {
      "lat": 41.0763791,
      "lng": 29.0636545
    },
    {
      "lat": 41.0778919,
      "lng": 29.0642506
    },
    {
      "lat": 41.0735978,
      "lng": 29.0717139
    },
    {
      "lat": 41.0661455,
      "lng": 29.077698
    },
    {
      "lat": 41.0648663,
      "lng": 29.0813671
    }
  ],
  "Ümraniye": [
    {
      "lat": 41.0241,
      "lng": 29.0831045
    },
    {
      "lat": 41.0247094,
      "lng": 29.0845963
    },
    {
      "lat": 41.0270281,
      "lng": 29.0813916
    },
    {
      "lat": 41.02943,
      "lng": 29.0803543
    },
    {
      "lat": 41.0317482,
      "lng": 29.0869393
    },
    {
      "lat": 41.0353091,
      "lng": 29.0879541
    },
    {
      "lat": 41.037177,
      "lng": 29.0903898
    },
    {
      "lat": 41.0403981,
      "lng": 29.0917005
    },
    {
      "lat": 41.0436881,
      "lng": 29.0896928
    },
    {
      "lat": 41.0524611,
      "lng": 29.0887062
    },
    {
      "lat": 41.0550053,
      "lng": 29.0868437
    },
    {
      "lat": 41.0562971,
      "lng": 29.083224
    },
    {
      "lat": 41.0602807,
      "lng": 29.0854978
    },
    {
      "lat": 41.0637433,
      "lng": 29.0836032
    },
    {
      "lat": 41.0654058,
      "lng": 29.0925996
    },
    {
      "lat": 41.0642397,
      "lng": 29.0979706
    },
    {
      "lat": 41.063783,
      "lng": 29.0956627
    },
    {
      "lat": 41.0611991,
      "lng": 29.0964418
    },
    {
      "lat": 41.060312,
      "lng": 29.1003692
    },
    {
      "lat": 41.061108,
      "lng": 29.1081923
    },
    {
      "lat": 41.0589836,
      "lng": 29.1135602
    },
    {
      "lat": 41.0521752,
      "lng": 29.119824
    },
    {
      "lat": 41.0499098,
      "lng": 29.1253001
    },
    {
      "lat": 41.0531464,
      "lng": 29.1338215
    },
    {
      "lat": 41.0519542,
      "lng": 29.1347877
    },
    {
      "lat": 41.0487526,
      "lng": 29.1343192
    },
    {
      "lat": 41.0449547,
      "lng": 29.1382718
    },
    {
      "lat": 41.0405026,
      "lng": 29.137882
    },
    {
      "lat": 41.0380943,
      "lng": 29.139501
    },
    {
      "lat": 41.0349612,
      "lng": 29.1392149
    },
    {
      "lat": 41.034246,
      "lng": 29.1403828
    },
    {
      "lat": 41.0368948,
      "lng": 29.147802
    },
    {
      "lat": 41.0367286,
      "lng": 29.1541195
    },
    {
      "lat": 41.034642,
      "lng": 29.162128
    },
    {
      "lat": 41.0302291,
      "lng": 29.1709218
    },
    {
      "lat": 41.0213176,
      "lng": 29.1797745
    },
    {
      "lat": 41.0151473,
      "lng": 29.183448
    },
    {
      "lat": 41.0132983,
      "lng": 29.1939505
    },
    {
      "lat": 41.0114265,
      "lng": 29.1947035
    },
    {
      "lat": 41.0088438,
      "lng": 29.1853685
    },
    {
      "lat": 41.0060035,
      "lng": 29.189307
    },
    {
      "lat": 40.9961907,
      "lng": 29.1930684
    },
    {
      "lat": 40.9925862,
      "lng": 29.1911406
    },
    {
      "lat": 40.9924676,
      "lng": 29.1927683
    },
    {
      "lat": 40.9896459,
      "lng": 29.1933844
    },
    {
      "lat": 40.9905432,
      "lng": 29.1796055
    },
    {
      "lat": 40.9941083,
      "lng": 29.165479
    },
    {
      "lat": 40.9969011,
      "lng": 29.1373802
    },
    {
      "lat": 40.9956919,
      "lng": 29.1206268
    },
    {
      "lat": 40.9963609,
      "lng": 29.1141017
    },
    {
      "lat": 40.9998463,
      "lng": 29.1070552
    },
    {
      "lat": 41.0070267,
      "lng": 29.0975132
    },
    {
      "lat": 41.0094753,
      "lng": 29.0894421
    },
    {
      "lat": 41.0119355,
      "lng": 29.0891581
    },
    {
      "lat": 41.01194,
      "lng": 29.0881391
    },
    {
      "lat": 41.0205945,
      "lng": 29.0834095
    },
    {
      "lat": 41.0236842,
      "lng": 29.0833801
    }
  ],
  "Beykoz": [
    {
      "lat": 41.110253,
      "lng": 29.0828859
    },
    {
      "lat": 41.115046,
      "lng": 29.087773
    },
    {
      "lat": 41.1177349,
      "lng": 29.0961273
    },
    {
      "lat": 41.1229641,
      "lng": 29.0977997
    },
    {
      "lat": 41.1261726,
      "lng": 29.0973008
    },
    {
      "lat": 41.1301426,
      "lng": 29.0929073
    },
    {
      "lat": 41.1344033,
      "lng": 29.0913667
    },
    {
      "lat": 41.1369102,
      "lng": 29.0854602
    },
    {
      "lat": 41.1368472,
      "lng": 29.0803528
    },
    {
      "lat": 41.1389197,
      "lng": 29.0781771
    },
    {
      "lat": 41.1404397,
      "lng": 29.0834657
    },
    {
      "lat": 41.139605,
      "lng": 29.078978
    },
    {
      "lat": 41.1412406,
      "lng": 29.073194
    },
    {
      "lat": 41.1431569,
      "lng": 29.0711649
    },
    {
      "lat": 41.1469369,
      "lng": 29.0739135
    },
    {
      "lat": 41.1478235,
      "lng": 29.0728524
    },
    {
      "lat": 41.1471057,
      "lng": 29.0740828
    },
    {
      "lat": 41.1487671,
      "lng": 29.0755981
    },
    {
      "lat": 41.1544962,
      "lng": 29.0779089
    },
    {
      "lat": 41.1573876,
      "lng": 29.0768757
    },
    {
      "lat": 41.1611886,
      "lng": 29.0724157
    },
    {
      "lat": 41.1645956,
      "lng": 29.0734935
    },
    {
      "lat": 41.1667079,
      "lng": 29.0757768
    },
    {
      "lat": 41.1673459,
      "lng": 29.0813717
    },
    {
      "lat": 41.1700517,
      "lng": 29.0866851
    },
    {
      "lat": 41.1731014,
      "lng": 29.0883944
    },
    {
      "lat": 41.178569,
      "lng": 29.0869832
    },
    {
      "lat": 41.1816548,
      "lng": 29.1017526
    },
    {
      "lat": 41.180741,
      "lng": 29.1066779
    },
    {
      "lat": 41.1839652,
      "lng": 29.1087632
    },
    {
      "lat": 41.1829603,
      "lng": 29.1125844
    },
    {
      "lat": 41.1846153,
      "lng": 29.1126681
    },
    {
      "lat": 41.1877689,
      "lng": 29.1186179
    },
    {
      "lat": 41.1884389,
      "lng": 29.1178981
    },
    {
      "lat": 41.191743,
      "lng": 29.119708
    },
    {
      "lat": 41.1943995,
      "lng": 29.1189992
    },
    {
      "lat": 41.1967124,
      "lng": 29.1201455
    },
    {
      "lat": 41.2002838,
      "lng": 29.1180584
    },
    {
      "lat": 41.2030607,
      "lng": 29.1264591
    },
    {
      "lat": 41.2021826,
      "lng": 29.1283696
    },
    {
      "lat": 41.2031409,
      "lng": 29.131043
    },
    {
      "lat": 41.205758,
      "lng": 29.131594
    },
    {
      "lat": 41.207401,
      "lng": 29.1297348
    },
    {
      "lat": 41.2055165,
      "lng": 29.126993
    },
    {
      "lat": 41.2045418,
      "lng": 29.1277152
    },
    {
      "lat": 41.2048244,
      "lng": 29.1253889
    },
    {
      "lat": 41.2084203,
      "lng": 29.1300433
    },
    {
      "lat": 41.2089591,
      "lng": 29.1350582
    },
    {
      "lat": 41.2129846,
      "lng": 29.1416323
    },
    {
      "lat": 41.2118446,
      "lng": 29.1466078
    },
    {
      "lat": 41.2130388,
      "lng": 29.149902
    },
    {
      "lat": 41.214742,
      "lng": 29.1522083
    },
    {
      "lat": 41.2180763,
      "lng": 29.1507315
    },
    {
      "lat": 41.2183719,
      "lng": 29.1535254
    },
    {
      "lat": 41.2196045,
      "lng": 29.1540356
    },
    {
      "lat": 41.2174759,
      "lng": 29.162021
    },
    {
      "lat": 41.2197637,
      "lng": 29.1620949
    },
    {
      "lat": 41.2198237,
      "lng": 29.1631888
    },
    {
      "lat": 41.2220638,
      "lng": 29.1633368
    },
    {
      "lat": 41.224459,
      "lng": 29.1654468
    },
    {
      "lat": 41.2244282,
      "lng": 29.1723463
    },
    {
      "lat": 41.221546,
      "lng": 29.175782
    },
    {
      "lat": 41.2225641,
      "lng": 29.1769865
    },
    {
      "lat": 41.221049,
      "lng": 29.1823201
    },
    {
      "lat": 41.220317,
      "lng": 29.1975679
    },
    {
      "lat": 41.2219137,
      "lng": 29.2007128
    },
    {
      "lat": 41.223362,
      "lng": 29.199438
    },
    {
      "lat": 41.2240472,
      "lng": 29.2000788
    },
    {
      "lat": 41.2234154,
      "lng": 29.2019443
    },
    {
      "lat": 41.2220356,
      "lng": 29.2014144
    },
    {
      "lat": 41.2214633,
      "lng": 29.2041751
    },
    {
      "lat": 41.2234775,
      "lng": 29.2141563
    },
    {
      "lat": 41.2245319,
      "lng": 29.2139095
    },
    {
      "lat": 41.2239434,
      "lng": 29.2147264
    },
    {
      "lat": 41.2260131,
      "lng": 29.2168493
    },
    {
      "lat": 41.2299832,
      "lng": 29.2138824
    },
    {
      "lat": 41.2313093,
      "lng": 29.2150599
    },
    {
      "lat": 41.231344,
      "lng": 29.2186259
    },
    {
      "lat": 41.2289465,
      "lng": 29.2194959
    },
    {
      "lat": 41.229143,
      "lng": 29.2228959
    },
    {
      "lat": 41.230581,
      "lng": 29.2239472
    },
    {
      "lat": 41.2281535,
      "lng": 29.2289027
    },
    {
      "lat": 41.2286806,
      "lng": 29.2327976
    },
    {
      "lat": 41.2298112,
      "lng": 29.2324687
    },
    {
      "lat": 41.2301233,
      "lng": 29.2341072
    },
    {
      "lat": 41.2285303,
      "lng": 29.2357427
    },
    {
      "lat": 41.2293418,
      "lng": 29.2378392
    },
    {
      "lat": 41.2278775,
      "lng": 29.2413709
    },
    {
      "lat": 41.2289998,
      "lng": 29.2440548
    },
    {
      "lat": 41.231968,
      "lng": 29.245632
    },
    {
      "lat": 41.232395,
      "lng": 29.250067
    },
    {
      "lat": 41.2341099,
      "lng": 29.2516963
    },
    {
      "lat": 41.2353335,
      "lng": 29.2563501
    },
    {
      "lat": 41.2306136,
      "lng": 29.257508
    },
    {
      "lat": 41.2312144,
      "lng": 29.2654311
    },
    {
      "lat": 41.2298521,
      "lng": 29.2675171
    },
    {
      "lat": 41.2280226,
      "lng": 29.2676521
    },
    {
      "lat": 41.2296151,
      "lng": 29.2707237
    },
    {
      "lat": 41.2279109,
      "lng": 29.2720559
    },
    {
      "lat": 41.22787,
      "lng": 29.277793
    },
    {
      "lat": 41.2225992,
      "lng": 29.2899337
    },
    {
      "lat": 41.220814,
      "lng": 29.309846
    },
    {
      "lat": 41.2193148,
      "lng": 29.3155863
    },
    {
      "lat": 41.2166314,
      "lng": 29.3189659
    },
    {
      "lat": 41.217047,
      "lng": 29.3273129
    },
    {
      "lat": 41.2153119,
      "lng": 29.3311002
    },
    {
      "lat": 41.2166263,
      "lng": 29.3324799
    },
    {
      "lat": 41.21437,
      "lng": 29.3322806
    },
    {
      "lat": 41.2112078,
      "lng": 29.3297247
    },
    {
      "lat": 41.2058842,
      "lng": 29.3328298
    },
    {
      "lat": 41.2048512,
      "lng": 29.3316469
    },
    {
      "lat": 41.2036116,
      "lng": 29.3324496
    },
    {
      "lat": 41.1954105,
      "lng": 29.3233455
    },
    {
      "lat": 41.19034,
      "lng": 29.321888
    },
    {
      "lat": 41.1894816,
      "lng": 29.3233032
    },
    {
      "lat": 41.183425,
      "lng": 29.3210642
    },
    {
      "lat": 41.1800069,
      "lng": 29.3242115
    },
    {
      "lat": 41.1764138,
      "lng": 29.3227118
    },
    {
      "lat": 41.1681457,
      "lng": 29.3240214
    },
    {
      "lat": 41.1694178,
      "lng": 29.3260493
    },
    {
      "lat": 41.1667305,
      "lng": 29.3271265
    },
    {
      "lat": 41.1642021,
      "lng": 29.326007
    },
    {
      "lat": 41.1630412,
      "lng": 29.3289009
    },
    {
      "lat": 41.1578409,
      "lng": 29.3292811
    },
    {
      "lat": 41.1593677,
      "lng": 29.3388077
    },
    {
      "lat": 41.1613715,
      "lng": 29.3407933
    },
    {
      "lat": 41.1585248,
      "lng": 29.3434548
    },
    {
      "lat": 41.155853,
      "lng": 29.3435604
    },
    {
      "lat": 41.1541671,
      "lng": 29.3462853
    },
    {
      "lat": 41.1517337,
      "lng": 29.3454193
    },
    {
      "lat": 41.1534673,
      "lng": 29.3507846
    },
    {
      "lat": 41.1522585,
      "lng": 29.3538685
    },
    {
      "lat": 41.1497455,
      "lng": 29.3568258
    },
    {
      "lat": 41.1469619,
      "lng": 29.3566146
    },
    {
      "lat": 41.1427944,
      "lng": 29.3537418
    },
    {
      "lat": 41.1432557,
      "lng": 29.3571426
    },
    {
      "lat": 41.1413468,
      "lng": 29.3636697
    },
    {
      "lat": 41.1356198,
      "lng": 29.3654018
    },
    {
      "lat": 41.1324697,
      "lng": 29.3647893
    },
    {
      "lat": 41.1266937,
      "lng": 29.3608062
    },
    {
      "lat": 41.1253552,
      "lng": 29.3591084
    },
    {
      "lat": 41.1249979,
      "lng": 29.3526347
    },
    {
      "lat": 41.1265662,
      "lng": 29.3499016
    },
    {
      "lat": 41.12889,
      "lng": 29.3508012
    },
    {
      "lat": 41.1296081,
      "lng": 29.3464159
    },
    {
      "lat": 41.1292131,
      "lng": 29.341411
    },
    {
      "lat": 41.127023,
      "lng": 29.3379791
    },
    {
      "lat": 41.1258717,
      "lng": 29.3278277
    },
    {
      "lat": 41.129818,
      "lng": 29.3197178
    },
    {
      "lat": 41.1279246,
      "lng": 29.3141084
    },
    {
      "lat": 41.1256724,
      "lng": 29.312071
    },
    {
      "lat": 41.1259714,
      "lng": 29.3029689
    },
    {
      "lat": 41.128662,
      "lng": 29.298603
    },
    {
      "lat": 41.128682,
      "lng": 29.2949913
    },
    {
      "lat": 41.1322095,
      "lng": 29.284381
    },
    {
      "lat": 41.128393,
      "lng": 29.2850954
    },
    {
      "lat": 41.1256923,
      "lng": 29.2820658
    },
    {
      "lat": 41.1206217,
      "lng": 29.2809386
    },
    {
      "lat": 41.1217618,
      "lng": 29.2756996
    },
    {
      "lat": 41.1199519,
      "lng": 29.2739532
    },
    {
      "lat": 41.1162124,
      "lng": 29.2627555
    },
    {
      "lat": 41.1187639,
      "lng": 29.2597285
    },
    {
      "lat": 41.1159253,
      "lng": 29.2567439
    },
    {
      "lat": 41.116029,
      "lng": 29.252849
    },
    {
      "lat": 41.114506,
      "lng": 29.2516742
    },
    {
      "lat": 41.1133677,
      "lng": 29.2532949
    },
    {
      "lat": 41.1119224,
      "lng": 29.2529311
    },
    {
      "lat": 41.1110129,
      "lng": 29.2489621
    },
    {
      "lat": 41.1078729,
      "lng": 29.2501197
    },
    {
      "lat": 41.105493,
      "lng": 29.2492102
    },
    {
      "lat": 41.10244,
      "lng": 29.2445632
    },
    {
      "lat": 41.1042842,
      "lng": 29.2424464
    },
    {
      "lat": 41.1023029,
      "lng": 29.2380641
    },
    {
      "lat": 41.1038232,
      "lng": 29.237386
    },
    {
      "lat": 41.105007,
      "lng": 29.2342936
    },
    {
      "lat": 41.1078729,
      "lng": 29.2349881
    },
    {
      "lat": 41.1074991,
      "lng": 29.2336652
    },
    {
      "lat": 41.1102154,
      "lng": 29.2338801
    },
    {
      "lat": 41.1099662,
      "lng": 29.2322099
    },
    {
      "lat": 41.1069135,
      "lng": 29.229845
    },
    {
      "lat": 41.1043715,
      "lng": 29.2219568
    },
    {
      "lat": 41.0967698,
      "lng": 29.2224033
    },
    {
      "lat": 41.0925698,
      "lng": 29.2163506
    },
    {
      "lat": 41.0925324,
      "lng": 29.2133739
    },
    {
      "lat": 41.0908374,
      "lng": 29.2131755
    },
    {
      "lat": 41.0916486,
      "lng": 29.2105448
    },
    {
      "lat": 41.0897186,
      "lng": 29.2092965
    },
    {
      "lat": 41.0905027,
      "lng": 29.207744
    },
    {
      "lat": 41.0881022,
      "lng": 29.2082562
    },
    {
      "lat": 41.0796578,
      "lng": 29.2035508
    },
    {
      "lat": 41.0764124,
      "lng": 29.2039349
    },
    {
      "lat": 41.073372,
      "lng": 29.2020143
    },
    {
      "lat": 41.0670252,
      "lng": 29.2052313
    },
    {
      "lat": 41.0649135,
      "lng": 29.2048151
    },
    {
      "lat": 41.0587953,
      "lng": 29.2099046
    },
    {
      "lat": 41.0564781,
      "lng": 29.207888
    },
    {
      "lat": 41.0561523,
      "lng": 29.2019023
    },
    {
      "lat": 41.0549237,
      "lng": 29.2014927
    },
    {
      "lat": 41.0535599,
      "lng": 29.1969474
    },
    {
      "lat": 41.0549237,
      "lng": 29.1913457
    },
    {
      "lat": 41.0541401,
      "lng": 29.1708694
    },
    {
      "lat": 41.0561436,
      "lng": 29.168382
    },
    {
      "lat": 41.0540235,
      "lng": 29.1674364
    },
    {
      "lat": 41.0526165,
      "lng": 29.1609578
    },
    {
      "lat": 41.0494404,
      "lng": 29.1545743
    },
    {
      "lat": 41.0491718,
      "lng": 29.148487
    },
    {
      "lat": 41.0473845,
      "lng": 29.147852
    },
    {
      "lat": 41.047478,
      "lng": 29.1420125
    },
    {
      "lat": 41.0431674,
      "lng": 29.141238
    },
    {
      "lat": 41.0413845,
      "lng": 29.1382718
    },
    {
      "lat": 41.0449547,
      "lng": 29.1382718
    },
    {
      "lat": 41.0487526,
      "lng": 29.1343192
    },
    {
      "lat": 41.0519542,
      "lng": 29.1347877
    },
    {
      "lat": 41.0531464,
      "lng": 29.1338215
    },
    {
      "lat": 41.0499098,
      "lng": 29.1253001
    },
    {
      "lat": 41.0521752,
      "lng": 29.119824
    },
    {
      "lat": 41.0589836,
      "lng": 29.1135602
    },
    {
      "lat": 41.061108,
      "lng": 29.1081923
    },
    {
      "lat": 41.060312,
      "lng": 29.1003692
    },
    {
      "lat": 41.0611991,
      "lng": 29.0964418
    },
    {
      "lat": 41.063783,
      "lng": 29.0956627
    },
    {
      "lat": 41.0642397,
      "lng": 29.0979706
    },
    {
      "lat": 41.0654058,
      "lng": 29.0925996
    },
    {
      "lat": 41.0637433,
      "lng": 29.0836032
    },
    {
      "lat": 41.0650292,
      "lng": 29.0795648
    },
    {
      "lat": 41.0735978,
      "lng": 29.0717139
    },
    {
      "lat": 41.0778919,
      "lng": 29.0642506
    },
    {
      "lat": 41.0851068,
      "lng": 29.0669161
    },
    {
      "lat": 41.0930172,
      "lng": 29.0655869
    },
    {
      "lat": 41.0944014,
      "lng": 29.0674665
    },
    {
      "lat": 41.0956239,
      "lng": 29.0650719
    },
    {
      "lat": 41.0976938,
      "lng": 29.0644024
    },
    {
      "lat": 41.1027446,
      "lng": 29.066174
    },
    {
      "lat": 41.1070073,
      "lng": 29.0732839
    },
    {
      "lat": 41.1071107,
      "lng": 29.0814671
    },
    {
      "lat": 41.110112,
      "lng": 29.0826789
    }
  ],
  "Beyoğlu": [
    {
      "lat": 41.0414651,
      "lng": 28.9480315
    },
    {
      "lat": 41.045489,
      "lng": 28.9415351
    },
    {
      "lat": 41.0493344,
      "lng": 28.9390119
    },
    {
      "lat": 41.0525362,
      "lng": 28.9402724
    },
    {
      "lat": 41.0555208,
      "lng": 28.9477059
    },
    {
      "lat": 41.064811,
      "lng": 28.9479899
    },
    {
      "lat": 41.0651811,
      "lng": 28.9513427
    },
    {
      "lat": 41.0640318,
      "lng": 28.9516944
    },
    {
      "lat": 41.0634818,
      "lng": 28.9494091
    },
    {
      "lat": 41.0625692,
      "lng": 28.9495803
    },
    {
      "lat": 41.0589316,
      "lng": 28.9548437
    },
    {
      "lat": 41.0536726,
      "lng": 28.9555373
    },
    {
      "lat": 41.0534978,
      "lng": 28.9618462
    },
    {
      "lat": 41.051326,
      "lng": 28.9624095
    },
    {
      "lat": 41.0476909,
      "lng": 28.967977
    },
    {
      "lat": 41.0455491,
      "lng": 28.9681265
    },
    {
      "lat": 41.0447684,
      "lng": 28.9714676
    },
    {
      "lat": 41.045737,
      "lng": 28.9757899
    },
    {
      "lat": 41.041281,
      "lng": 28.9817483
    },
    {
      "lat": 41.0421673,
      "lng": 28.9828861
    },
    {
      "lat": 41.0392014,
      "lng": 28.993129
    },
    {
      "lat": 41.0367648,
      "lng": 28.9957917
    },
    {
      "lat": 41.0349899,
      "lng": 28.9937372
    },
    {
      "lat": 41.0326079,
      "lng": 28.9943929
    },
    {
      "lat": 41.0326094,
      "lng": 28.9921295
    },
    {
      "lat": 41.0281607,
      "lng": 28.9884679
    },
    {
      "lat": 41.0218483,
      "lng": 28.9768677
    },
    {
      "lat": 41.021697,
      "lng": 28.9728184
    },
    {
      "lat": 41.0223576,
      "lng": 28.9699042
    },
    {
      "lat": 41.024888,
      "lng": 28.9671736
    },
    {
      "lat": 41.0279948,
      "lng": 28.9660719
    },
    {
      "lat": 41.0289049,
      "lng": 28.9672885
    },
    {
      "lat": 41.0311348,
      "lng": 28.9656802
    },
    {
      "lat": 41.0338777,
      "lng": 28.960882
    },
    {
      "lat": 41.0348895,
      "lng": 28.9524144
    },
    {
      "lat": 41.0356999,
      "lng": 28.9535579
    },
    {
      "lat": 41.0353942,
      "lng": 28.9526165
    },
    {
      "lat": 41.0412687,
      "lng": 28.9482625
    }
  ],
  "Beşiktaş": [
    {
      "lat": 41.0511252,
      "lng": 29.0024028
    },
    {
      "lat": 41.0555261,
      "lng": 28.9987099
    },
    {
      "lat": 41.0578043,
      "lng": 29.0011464
    },
    {
      "lat": 41.0667548,
      "lng": 29.0031939
    },
    {
      "lat": 41.06632,
      "lng": 29.007221
    },
    {
      "lat": 41.0629144,
      "lng": 29.0117277
    },
    {
      "lat": 41.0718582,
      "lng": 29.0159318
    },
    {
      "lat": 41.0760932,
      "lng": 29.0147426
    },
    {
      "lat": 41.0859987,
      "lng": 29.0072697
    },
    {
      "lat": 41.093632,
      "lng": 29.0053975
    },
    {
      "lat": 41.098885,
      "lng": 29.007852
    },
    {
      "lat": 41.1066585,
      "lng": 29.0144507
    },
    {
      "lat": 41.1014915,
      "lng": 29.018467
    },
    {
      "lat": 41.0990947,
      "lng": 29.0231261
    },
    {
      "lat": 41.0991837,
      "lng": 29.0330532
    },
    {
      "lat": 41.0953461,
      "lng": 29.028317
    },
    {
      "lat": 41.0941902,
      "lng": 29.0233028
    },
    {
      "lat": 41.0906867,
      "lng": 29.0419917
    },
    {
      "lat": 41.0847707,
      "lng": 29.0418732
    },
    {
      "lat": 41.0853523,
      "lng": 29.0468609
    },
    {
      "lat": 41.084036,
      "lng": 29.0483449
    },
    {
      "lat": 41.0839033,
      "lng": 29.0551191
    },
    {
      "lat": 41.0811127,
      "lng": 29.0547586
    },
    {
      "lat": 41.0777378,
      "lng": 29.0444285
    },
    {
      "lat": 41.0750033,
      "lng": 29.0440872
    },
    {
      "lat": 41.067989,
      "lng": 29.0464561
    },
    {
      "lat": 41.0665331,
      "lng": 29.0422893
    },
    {
      "lat": 41.0629084,
      "lng": 29.0408882
    },
    {
      "lat": 41.0593926,
      "lng": 29.036575
    },
    {
      "lat": 41.0497099,
      "lng": 29.032807
    },
    {
      "lat": 41.0367648,
      "lng": 28.9957917
    },
    {
      "lat": 41.0392014,
      "lng": 28.993129
    },
    {
      "lat": 41.0418166,
      "lng": 28.9931034
    },
    {
      "lat": 41.0406679,
      "lng": 28.9967002
    },
    {
      "lat": 41.0435618,
      "lng": 28.9953529
    },
    {
      "lat": 41.0441141,
      "lng": 28.9970517
    },
    {
      "lat": 41.0459122,
      "lng": 28.9960968
    },
    {
      "lat": 41.0474184,
      "lng": 28.996841
    },
    {
      "lat": 41.0499111,
      "lng": 28.998374
    },
    {
      "lat": 41.0491593,
      "lng": 29.0007773
    },
    {
      "lat": 41.0504979,
      "lng": 29.0022066
    }
  ],
  "Kağıthane": [
    {
      "lat": 41.1028438,
      "lng": 28.98474
    },
    {
      "lat": 41.0988636,
      "lng": 28.985531
    },
    {
      "lat": 41.0994013,
      "lng": 28.9960263
    },
    {
      "lat": 41.1010905,
      "lng": 28.9991641
    },
    {
      "lat": 41.0989238,
      "lng": 29.0040028
    },
    {
      "lat": 41.0927344,
      "lng": 29.0044373
    },
    {
      "lat": 41.0846791,
      "lng": 29.0083175
    },
    {
      "lat": 41.0842005,
      "lng": 29.0048664
    },
    {
      "lat": 41.0791552,
      "lng": 29.0076484
    },
    {
      "lat": 41.0760231,
      "lng": 29.0071705
    },
    {
      "lat": 41.0747681,
      "lng": 29.0008966
    },
    {
      "lat": 41.0781815,
      "lng": 28.9892802
    },
    {
      "lat": 41.0722561,
      "lng": 28.9884084
    },
    {
      "lat": 41.0691363,
      "lng": 28.9827183
    },
    {
      "lat": 41.070786,
      "lng": 28.9796805
    },
    {
      "lat": 41.0663968,
      "lng": 28.9749625
    },
    {
      "lat": 41.0642073,
      "lng": 28.9697541
    },
    {
      "lat": 41.0531896,
      "lng": 28.9613658
    },
    {
      "lat": 41.0536726,
      "lng": 28.9555373
    },
    {
      "lat": 41.0589316,
      "lng": 28.9548437
    },
    {
      "lat": 41.0634818,
      "lng": 28.9494091
    },
    {
      "lat": 41.0640318,
      "lng": 28.9516944
    },
    {
      "lat": 41.0657533,
      "lng": 28.9513273
    },
    {
      "lat": 41.0688974,
      "lng": 28.9560154
    },
    {
      "lat": 41.0739921,
      "lng": 28.9568664
    },
    {
      "lat": 41.0803378,
      "lng": 28.9636248
    },
    {
      "lat": 41.0829742,
      "lng": 28.9628711
    },
    {
      "lat": 41.085469,
      "lng": 28.963995
    },
    {
      "lat": 41.0865251,
      "lng": 28.9679281
    },
    {
      "lat": 41.0904843,
      "lng": 28.968023
    },
    {
      "lat": 41.0987419,
      "lng": 28.9588451
    },
    {
      "lat": 41.1006095,
      "lng": 28.9540976
    },
    {
      "lat": 41.1048578,
      "lng": 28.9538742
    },
    {
      "lat": 41.1056604,
      "lng": 28.960205
    },
    {
      "lat": 41.108233,
      "lng": 28.965497
    },
    {
      "lat": 41.1071766,
      "lng": 28.9682022
    },
    {
      "lat": 41.1037625,
      "lng": 28.9657116
    },
    {
      "lat": 41.1023396,
      "lng": 28.9697671
    },
    {
      "lat": 41.1031279,
      "lng": 28.9749199
    },
    {
      "lat": 41.1049296,
      "lng": 28.9760443
    },
    {
      "lat": 41.1030651,
      "lng": 28.9779009
    },
    {
      "lat": 41.1048529,
      "lng": 28.9815844
    },
    {
      "lat": 41.103549,
      "lng": 28.9826927
    },
    {
      "lat": 41.1040226,
      "lng": 28.9840801
    }
  ],
  "Sarıyer": [
    {
      "lat": 41.2621955,
      "lng": 28.9494334
    },
    {
      "lat": 41.2622894,
      "lng": 28.9546304
    },
    {
      "lat": 41.2600278,
      "lng": 28.9574124
    },
    {
      "lat": 41.2584361,
      "lng": 28.9628848
    },
    {
      "lat": 41.255218,
      "lng": 28.964807
    },
    {
      "lat": 41.2539873,
      "lng": 28.9681997
    },
    {
      "lat": 41.252333,
      "lng": 28.982376
    },
    {
      "lat": 41.2471418,
      "lng": 29.0011303
    },
    {
      "lat": 41.2451836,
      "lng": 29.0198306
    },
    {
      "lat": 41.2462685,
      "lng": 29.0332957
    },
    {
      "lat": 41.2474597,
      "lng": 29.0344875
    },
    {
      "lat": 41.2494724,
      "lng": 29.033665
    },
    {
      "lat": 41.2501741,
      "lng": 29.0370126
    },
    {
      "lat": 41.2519328,
      "lng": 29.0385659
    },
    {
      "lat": 41.2565238,
      "lng": 29.0380783
    },
    {
      "lat": 41.2564391,
      "lng": 29.0418387
    },
    {
      "lat": 41.2548421,
      "lng": 29.0416831
    },
    {
      "lat": 41.2536161,
      "lng": 29.0442044
    },
    {
      "lat": 41.2570239,
      "lng": 29.0495152
    },
    {
      "lat": 41.254796,
      "lng": 29.054225
    },
    {
      "lat": 41.255065,
      "lng": 29.060696
    },
    {
      "lat": 41.2536639,
      "lng": 29.0623744
    },
    {
      "lat": 41.2516655,
      "lng": 29.0621476
    },
    {
      "lat": 41.2506727,
      "lng": 29.0645631
    },
    {
      "lat": 41.2535514,
      "lng": 29.0674454
    },
    {
      "lat": 41.2522522,
      "lng": 29.0674511
    },
    {
      "lat": 41.2527132,
      "lng": 29.0707185
    },
    {
      "lat": 41.2516658,
      "lng": 29.0721832
    },
    {
      "lat": 41.2486963,
      "lng": 29.0710278
    },
    {
      "lat": 41.2478941,
      "lng": 29.0723515
    },
    {
      "lat": 41.2497589,
      "lng": 29.0738087
    },
    {
      "lat": 41.2496861,
      "lng": 29.0753716
    },
    {
      "lat": 41.2545597,
      "lng": 29.0779629
    },
    {
      "lat": 41.251711,
      "lng": 29.0802042
    },
    {
      "lat": 41.2503972,
      "lng": 29.0790851
    },
    {
      "lat": 41.248828,
      "lng": 29.0796924
    },
    {
      "lat": 41.2499212,
      "lng": 29.0845326
    },
    {
      "lat": 41.249265,
      "lng": 29.0831387
    },
    {
      "lat": 41.2474261,
      "lng": 29.0848503
    },
    {
      "lat": 41.2455969,
      "lng": 29.0846954
    },
    {
      "lat": 41.2477958,
      "lng": 29.0902025
    },
    {
      "lat": 41.2468163,
      "lng": 29.0916388
    },
    {
      "lat": 41.2436662,
      "lng": 29.0916072
    },
    {
      "lat": 41.2453917,
      "lng": 29.0933204
    },
    {
      "lat": 41.2436768,
      "lng": 29.0973274
    },
    {
      "lat": 41.2420381,
      "lng": 29.0985524
    },
    {
      "lat": 41.2401907,
      "lng": 29.0977209
    },
    {
      "lat": 41.242041,
      "lng": 29.1003634
    },
    {
      "lat": 41.2413982,
      "lng": 29.1029407
    },
    {
      "lat": 41.2406557,
      "lng": 29.1026285
    },
    {
      "lat": 41.2401245,
      "lng": 29.1055376
    },
    {
      "lat": 41.2387415,
      "lng": 29.1050744
    },
    {
      "lat": 41.2396657,
      "lng": 29.1070209
    },
    {
      "lat": 41.2377294,
      "lng": 29.105377
    },
    {
      "lat": 41.2371882,
      "lng": 29.1061682
    },
    {
      "lat": 41.238516,
      "lng": 29.109827
    },
    {
      "lat": 41.2377734,
      "lng": 29.1121806
    },
    {
      "lat": 41.2353499,
      "lng": 29.1090465
    },
    {
      "lat": 41.2339606,
      "lng": 29.1162318
    },
    {
      "lat": 41.2287642,
      "lng": 29.1148414
    },
    {
      "lat": 41.231842,
      "lng": 29.1138802
    },
    {
      "lat": 41.2334376,
      "lng": 29.1152919
    },
    {
      "lat": 41.234073,
      "lng": 29.1133322
    },
    {
      "lat": 41.2320042,
      "lng": 29.1132943
    },
    {
      "lat": 41.2313904,
      "lng": 29.1119855
    },
    {
      "lat": 41.2296367,
      "lng": 29.1139531
    },
    {
      "lat": 41.2242561,
      "lng": 29.1080843
    },
    {
      "lat": 41.22291,
      "lng": 29.1097166
    },
    {
      "lat": 41.2211217,
      "lng": 29.106375
    },
    {
      "lat": 41.2168432,
      "lng": 29.106774
    },
    {
      "lat": 41.2141634,
      "lng": 29.1117815
    },
    {
      "lat": 41.2136178,
      "lng": 29.1094649
    },
    {
      "lat": 41.2129198,
      "lng": 29.1108768
    },
    {
      "lat": 41.2073384,
      "lng": 29.1048583
    },
    {
      "lat": 41.2064101,
      "lng": 29.1053432
    },
    {
      "lat": 41.2051349,
      "lng": 29.1033507
    },
    {
      "lat": 41.2060705,
      "lng": 29.1001675
    },
    {
      "lat": 41.2028664,
      "lng": 29.0978292
    },
    {
      "lat": 41.2003617,
      "lng": 29.091431
    },
    {
      "lat": 41.1875721,
      "lng": 29.0815523
    },
    {
      "lat": 41.1856358,
      "lng": 29.0771461
    },
    {
      "lat": 41.1796944,
      "lng": 29.0741686
    },
    {
      "lat": 41.1808707,
      "lng": 29.0738494
    },
    {
      "lat": 41.1750224,
      "lng": 29.0727073
    },
    {
      "lat": 41.1706402,
      "lng": 29.0604421
    },
    {
      "lat": 41.1688852,
      "lng": 29.0581564
    },
    {
      "lat": 41.1657578,
      "lng": 29.0570347
    },
    {
      "lat": 41.1647553,
      "lng": 29.051774
    },
    {
      "lat": 41.1611418,
      "lng": 29.0462389
    },
    {
      "lat": 41.1587205,
      "lng": 29.0382013
    },
    {
      "lat": 41.1567372,
      "lng": 29.0363909
    },
    {
      "lat": 41.1546466,
      "lng": 29.0368106
    },
    {
      "lat": 41.1529166,
      "lng": 29.0413836
    },
    {
      "lat": 41.1496525,
      "lng": 29.04449
    },
    {
      "lat": 41.1469566,
      "lng": 29.0524003
    },
    {
      "lat": 41.1396613,
      "lng": 29.0579745
    },
    {
      "lat": 41.1385837,
      "lng": 29.0542289
    },
    {
      "lat": 41.1357071,
      "lng": 29.0610878
    },
    {
      "lat": 41.130512,
      "lng": 29.0642364
    },
    {
      "lat": 41.1275058,
      "lng": 29.0700643
    },
    {
      "lat": 41.1245372,
      "lng": 29.0716977
    },
    {
      "lat": 41.1202092,
      "lng": 29.070327
    },
    {
      "lat": 41.1165493,
      "lng": 29.0643509
    },
    {
      "lat": 41.1131254,
      "lng": 29.0617587
    },
    {
      "lat": 41.1149429,
      "lng": 29.0571567
    },
    {
      "lat": 41.1137722,
      "lng": 29.0543508
    },
    {
      "lat": 41.1134941,
      "lng": 29.0576907
    },
    {
      "lat": 41.1093226,
      "lng": 29.0593579
    },
    {
      "lat": 41.098917,
      "lng": 29.0536449
    },
    {
      "lat": 41.0980891,
      "lng": 29.0542457
    },
    {
      "lat": 41.0976946,
      "lng": 29.0528552
    },
    {
      "lat": 41.0979339,
      "lng": 29.0545118
    },
    {
      "lat": 41.0948485,
      "lng": 29.0540054
    },
    {
      "lat": 41.0907802,
      "lng": 29.0572087
    },
    {
      "lat": 41.0816974,
      "lng": 29.0560328
    },
    {
      "lat": 41.081221,
      "lng": 29.0546498
    },
    {
      "lat": 41.0841081,
      "lng": 29.0545611
    },
    {
      "lat": 41.084036,
      "lng": 29.0483449
    },
    {
      "lat": 41.0853523,
      "lng": 29.0468609
    },
    {
      "lat": 41.0847707,
      "lng": 29.0418732
    },
    {
      "lat": 41.0906867,
      "lng": 29.0419917
    },
    {
      "lat": 41.0941902,
      "lng": 29.0233028
    },
    {
      "lat": 41.0953461,
      "lng": 29.028317
    },
    {
      "lat": 41.0991837,
      "lng": 29.0330532
    },
    {
      "lat": 41.0990947,
      "lng": 29.0231261
    },
    {
      "lat": 41.1014915,
      "lng": 29.018467
    },
    {
      "lat": 41.1066585,
      "lng": 29.0144507
    },
    {
      "lat": 41.0955845,
      "lng": 29.0058762
    },
    {
      "lat": 41.0901712,
      "lng": 29.0058428
    },
    {
      "lat": 41.0935107,
      "lng": 29.0042174
    },
    {
      "lat": 41.0985963,
      "lng": 29.004212
    },
    {
      "lat": 41.1005933,
      "lng": 29.0018249
    },
    {
      "lat": 41.1010905,
      "lng": 28.9991641
    },
    {
      "lat": 41.0995903,
      "lng": 28.9971708
    },
    {
      "lat": 41.0986691,
      "lng": 28.9869118
    },
    {
      "lat": 41.0988636,
      "lng": 28.985531
    },
    {
      "lat": 41.1028438,
      "lng": 28.98474
    },
    {
      "lat": 41.1049091,
      "lng": 28.982176
    },
    {
      "lat": 41.1030651,
      "lng": 28.9779009
    },
    {
      "lat": 41.1049296,
      "lng": 28.9760443
    },
    {
      "lat": 41.1031279,
      "lng": 28.9749199
    },
    {
      "lat": 41.1023396,
      "lng": 28.9697671
    },
    {
      "lat": 41.103237,
      "lng": 28.9662909
    },
    {
      "lat": 41.1048458,
      "lng": 28.9658725
    },
    {
      "lat": 41.1071766,
      "lng": 28.9682022
    },
    {
      "lat": 41.1133472,
      "lng": 28.9585316
    },
    {
      "lat": 41.1174234,
      "lng": 28.9624177
    },
    {
      "lat": 41.1241116,
      "lng": 28.9590099
    },
    {
      "lat": 41.1280521,
      "lng": 28.960086
    },
    {
      "lat": 41.1319248,
      "lng": 28.9650482
    },
    {
      "lat": 41.1334558,
      "lng": 28.9651678
    },
    {
      "lat": 41.1341988,
      "lng": 28.9632547
    },
    {
      "lat": 41.1362476,
      "lng": 28.9669315
    },
    {
      "lat": 41.140435,
      "lng": 28.9688745
    },
    {
      "lat": 41.1444646,
      "lng": 28.9740759
    },
    {
      "lat": 41.1481563,
      "lng": 28.9762581
    },
    {
      "lat": 41.1507073,
      "lng": 28.9751929
    },
    {
      "lat": 41.1534329,
      "lng": 28.9757767
    },
    {
      "lat": 41.1574772,
      "lng": 28.9713979
    },
    {
      "lat": 41.1581365,
      "lng": 28.96807
    },
    {
      "lat": 41.1566859,
      "lng": 28.9593123
    },
    {
      "lat": 41.1580046,
      "lng": 28.9570353
    },
    {
      "lat": 41.1604223,
      "lng": 28.9578527
    },
    {
      "lat": 41.1604662,
      "lng": 28.9520143
    },
    {
      "lat": 41.1936445,
      "lng": 28.9540577
    },
    {
      "lat": 41.1950064,
      "lng": 28.9506714
    },
    {
      "lat": 41.1992238,
      "lng": 28.9480441
    },
    {
      "lat": 41.2034057,
      "lng": 28.9477696
    },
    {
      "lat": 41.2146467,
      "lng": 28.9534025
    },
    {
      "lat": 41.2192808,
      "lng": 28.9538488
    },
    {
      "lat": 41.2208004,
      "lng": 28.9532614
    },
    {
      "lat": 41.2214779,
      "lng": 28.9417368
    },
    {
      "lat": 41.222175,
      "lng": 28.938535
    },
    {
      "lat": 41.2234425,
      "lng": 28.9382823
    },
    {
      "lat": 41.2223018,
      "lng": 28.9371027
    },
    {
      "lat": 41.2253436,
      "lng": 28.9370184
    },
    {
      "lat": 41.2249634,
      "lng": 28.9349121
    },
    {
      "lat": 41.2295893,
      "lng": 28.9351648
    },
    {
      "lat": 41.2312991,
      "lng": 28.9327097
    },
    {
      "lat": 41.2372021,
      "lng": 28.9357153
    },
    {
      "lat": 41.2424329,
      "lng": 28.9366793
    },
    {
      "lat": 41.2484065,
      "lng": 28.9407257
    },
    {
      "lat": 41.2511937,
      "lng": 28.9403044
    },
    {
      "lat": 41.2563245,
      "lng": 28.9432534
    },
    {
      "lat": 41.2587948,
      "lng": 28.9484772
    }
  ],
  "Şişli": [
    {
      "lat": 41.05521,
      "lng": 28.9626398
    },
    {
      "lat": 41.0642073,
      "lng": 28.9697541
    },
    {
      "lat": 41.0663968,
      "lng": 28.9749625
    },
    {
      "lat": 41.070786,
      "lng": 28.9796805
    },
    {
      "lat": 41.0691363,
      "lng": 28.9827183
    },
    {
      "lat": 41.0725414,
      "lng": 28.9887862
    },
    {
      "lat": 41.0781815,
      "lng": 28.9892802
    },
    {
      "lat": 41.0747681,
      "lng": 29.0008966
    },
    {
      "lat": 41.0758876,
      "lng": 29.0070471
    },
    {
      "lat": 41.0791552,
      "lng": 29.0076484
    },
    {
      "lat": 41.0842005,
      "lng": 29.0048664
    },
    {
      "lat": 41.0846791,
      "lng": 29.0083175
    },
    {
      "lat": 41.0726243,
      "lng": 29.0160624
    },
    {
      "lat": 41.0629144,
      "lng": 29.0117277
    },
    {
      "lat": 41.06632,
      "lng": 29.007221
    },
    {
      "lat": 41.0667548,
      "lng": 29.0031939
    },
    {
      "lat": 41.0578043,
      "lng": 29.0011464
    },
    {
      "lat": 41.0555261,
      "lng": 28.9987099
    },
    {
      "lat": 41.0504979,
      "lng": 29.0022066
    },
    {
      "lat": 41.0491593,
      "lng": 29.0007773
    },
    {
      "lat": 41.0497948,
      "lng": 28.9982304
    },
    {
      "lat": 41.0459122,
      "lng": 28.9960968
    },
    {
      "lat": 41.0441141,
      "lng": 28.9970517
    },
    {
      "lat": 41.0435618,
      "lng": 28.9953529
    },
    {
      "lat": 41.0406679,
      "lng": 28.9967002
    },
    {
      "lat": 41.0418166,
      "lng": 28.9931034
    },
    {
      "lat": 41.0392014,
      "lng": 28.993129
    },
    {
      "lat": 41.0421673,
      "lng": 28.9828861
    },
    {
      "lat": 41.041281,
      "lng": 28.9817483
    },
    {
      "lat": 41.045737,
      "lng": 28.9757899
    },
    {
      "lat": 41.0447684,
      "lng": 28.9714676
    },
    {
      "lat": 41.0455491,
      "lng": 28.9681265
    },
    {
      "lat": 41.0476909,
      "lng": 28.967977
    },
    {
      "lat": 41.051326,
      "lng": 28.9624095
    },
    {
      "lat": 41.0543118,
      "lng": 28.9623159
    }
  ],
  "Arnavutköy": [
    {
      "lat": 41.1024971,
      "lng": 28.6622949
    },
    {
      "lat": 41.0987429,
      "lng": 28.6573652
    },
    {
      "lat": 41.1001376,
      "lng": 28.6561066
    },
    {
      "lat": 41.0997471,
      "lng": 28.652701
    },
    {
      "lat": 41.1014765,
      "lng": 28.6456678
    },
    {
      "lat": 41.1035755,
      "lng": 28.6430789
    },
    {
      "lat": 41.0981109,
      "lng": 28.6395951
    },
    {
      "lat": 41.0981109,
      "lng": 28.6385392
    },
    {
      "lat": 41.0960169,
      "lng": 28.6392616
    },
    {
      "lat": 41.0950118,
      "lng": 28.6355939
    },
    {
      "lat": 41.0887553,
      "lng": 28.6335702
    },
    {
      "lat": 41.092189,
      "lng": 28.6296336
    },
    {
      "lat": 41.0931661,
      "lng": 28.6310229
    },
    {
      "lat": 41.0965592,
      "lng": 28.6292556
    },
    {
      "lat": 41.100396,
      "lng": 28.625174
    },
    {
      "lat": 41.1066739,
      "lng": 28.6222285
    },
    {
      "lat": 41.1075617,
      "lng": 28.6228597
    },
    {
      "lat": 41.1101931,
      "lng": 28.6192831
    },
    {
      "lat": 41.1183509,
      "lng": 28.614507
    },
    {
      "lat": 41.1176854,
      "lng": 28.6112754
    },
    {
      "lat": 41.1156566,
      "lng": 28.6095088
    },
    {
      "lat": 41.111128,
      "lng": 28.6083239
    },
    {
      "lat": 41.1121831,
      "lng": 28.6046399
    },
    {
      "lat": 41.1139199,
      "lng": 28.6034118
    },
    {
      "lat": 41.1183184,
      "lng": 28.6041443
    },
    {
      "lat": 41.1199577,
      "lng": 28.6012144
    },
    {
      "lat": 41.1198116,
      "lng": 28.5976596
    },
    {
      "lat": 41.1226984,
      "lng": 28.5955335
    },
    {
      "lat": 41.1266795,
      "lng": 28.5949275
    },
    {
      "lat": 41.1290884,
      "lng": 28.5925375
    },
    {
      "lat": 41.126071,
      "lng": 28.590787
    },
    {
      "lat": 41.1278459,
      "lng": 28.587993
    },
    {
      "lat": 41.1266542,
      "lng": 28.5868149
    },
    {
      "lat": 41.127922,
      "lng": 28.5843912
    },
    {
      "lat": 41.1270345,
      "lng": 28.5806546
    },
    {
      "lat": 41.1174237,
      "lng": 28.571256
    },
    {
      "lat": 41.1175049,
      "lng": 28.5691824
    },
    {
      "lat": 41.1142384,
      "lng": 28.5668395
    },
    {
      "lat": 41.1155572,
      "lng": 28.5624499
    },
    {
      "lat": 41.120134,
      "lng": 28.5632476
    },
    {
      "lat": 41.1287679,
      "lng": 28.5743818
    },
    {
      "lat": 41.1383255,
      "lng": 28.5704521
    },
    {
      "lat": 41.1408534,
      "lng": 28.5679142
    },
    {
      "lat": 41.1520736,
      "lng": 28.5803582
    },
    {
      "lat": 41.1640316,
      "lng": 28.5859253
    },
    {
      "lat": 41.1666201,
      "lng": 28.591738
    },
    {
      "lat": 41.171612,
      "lng": 28.594276
    },
    {
      "lat": 41.185269,
      "lng": 28.5953663
    },
    {
      "lat": 41.190719,
      "lng": 28.5947441
    },
    {
      "lat": 41.2052742,
      "lng": 28.5857705
    },
    {
      "lat": 41.2076812,
      "lng": 28.5861803
    },
    {
      "lat": 41.2163374,
      "lng": 28.583633
    },
    {
      "lat": 41.2172611,
      "lng": 28.582405
    },
    {
      "lat": 41.2204634,
      "lng": 28.5837967
    },
    {
      "lat": 41.2292072,
      "lng": 28.5818319
    },
    {
      "lat": 41.231693,
      "lng": 28.5824573
    },
    {
      "lat": 41.2293888,
      "lng": 28.5792248
    },
    {
      "lat": 41.2315722,
      "lng": 28.578422
    },
    {
      "lat": 41.2337595,
      "lng": 28.5752443
    },
    {
      "lat": 41.2363315,
      "lng": 28.5780719
    },
    {
      "lat": 41.2384781,
      "lng": 28.5781797
    },
    {
      "lat": 41.2412321,
      "lng": 28.5761868
    },
    {
      "lat": 41.2451807,
      "lng": 28.5763753
    },
    {
      "lat": 41.2463551,
      "lng": 28.5778296
    },
    {
      "lat": 41.2486026,
      "lng": 28.5752443
    },
    {
      "lat": 41.2500604,
      "lng": 28.5763484
    },
    {
      "lat": 41.2529152,
      "lng": 28.5753251
    },
    {
      "lat": 41.2535226,
      "lng": 28.5761868
    },
    {
      "lat": 41.2554459,
      "lng": 28.574598
    },
    {
      "lat": 41.2567213,
      "lng": 28.5762407
    },
    {
      "lat": 41.2579968,
      "lng": 28.5755944
    },
    {
      "lat": 41.2612358,
      "lng": 28.5610521
    },
    {
      "lat": 41.2596771,
      "lng": 28.5505764
    },
    {
      "lat": 41.2641508,
      "lng": 28.5465369
    },
    {
      "lat": 41.2668835,
      "lng": 28.5467523
    },
    {
      "lat": 41.2703448,
      "lng": 28.5445979
    },
    {
      "lat": 41.2757084,
      "lng": 28.5445171
    },
    {
      "lat": 41.2788656,
      "lng": 28.5521922
    },
    {
      "lat": 41.2869604,
      "lng": 28.551869
    },
    {
      "lat": 41.2950744,
      "lng": 28.5567164
    },
    {
      "lat": 41.3017914,
      "lng": 28.5561239
    },
    {
      "lat": 41.3060196,
      "lng": 28.5579821
    },
    {
      "lat": 41.3093727,
      "lng": 28.5572727
    },
    {
      "lat": 41.3536243,
      "lng": 28.5730883
    },
    {
      "lat": 41.3660487,
      "lng": 28.5653133
    },
    {
      "lat": 41.3711307,
      "lng": 28.5342134
    },
    {
      "lat": 41.3831754,
      "lng": 28.5196667
    },
    {
      "lat": 41.3876916,
      "lng": 28.4955893
    },
    {
      "lat": 41.390082,
      "lng": 28.4913939
    },
    {
      "lat": 41.3943642,
      "lng": 28.4902094
    },
    {
      "lat": 41.3961571,
      "lng": 28.4912866
    },
    {
      "lat": 41.4049443,
      "lng": 28.491152
    },
    {
      "lat": 41.4076459,
      "lng": 28.4932054
    },
    {
      "lat": 41.3898834,
      "lng": 28.53847
    },
    {
      "lat": 41.385551,
      "lng": 28.55763
    },
    {
      "lat": 41.3742546,
      "lng": 28.5776236
    },
    {
      "lat": 41.3527927,
      "lng": 28.6307621
    },
    {
      "lat": 41.3492493,
      "lng": 28.6443089
    },
    {
      "lat": 41.3492546,
      "lng": 28.656326
    },
    {
      "lat": 41.3464799,
      "lng": 28.660461
    },
    {
      "lat": 41.3428418,
      "lng": 28.6736498
    },
    {
      "lat": 41.343433,
      "lng": 28.67755
    },
    {
      "lat": 41.3465322,
      "lng": 28.6800689
    },
    {
      "lat": 41.34764,
      "lng": 28.679532
    },
    {
      "lat": 41.3483364,
      "lng": 28.6834163
    },
    {
      "lat": 41.3458933,
      "lng": 28.6850996
    },
    {
      "lat": 41.3451427,
      "lng": 28.6878857
    },
    {
      "lat": 41.3431207,
      "lng": 28.6868436
    },
    {
      "lat": 41.3449593,
      "lng": 28.6862216
    },
    {
      "lat": 41.3446378,
      "lng": 28.6838539
    },
    {
      "lat": 41.3414002,
      "lng": 28.6862673
    },
    {
      "lat": 41.328828,
      "lng": 28.719234
    },
    {
      "lat": 41.3258496,
      "lng": 28.7306459
    },
    {
      "lat": 41.3273943,
      "lng": 28.7351068
    },
    {
      "lat": 41.3259712,
      "lng": 28.742029
    },
    {
      "lat": 41.3266515,
      "lng": 28.7478664
    },
    {
      "lat": 41.3288534,
      "lng": 28.7519045
    },
    {
      "lat": 41.3285439,
      "lng": 28.7535172
    },
    {
      "lat": 41.323086,
      "lng": 28.7627832
    },
    {
      "lat": 41.3244876,
      "lng": 28.7695797
    },
    {
      "lat": 41.317475,
      "lng": 28.7742725
    },
    {
      "lat": 41.3126192,
      "lng": 28.7852863
    },
    {
      "lat": 41.3131064,
      "lng": 28.7816399
    },
    {
      "lat": 41.3119733,
      "lng": 28.7806861
    },
    {
      "lat": 41.3096675,
      "lng": 28.7802292
    },
    {
      "lat": 41.3083276,
      "lng": 28.7817872
    },
    {
      "lat": 41.3067867,
      "lng": 28.7861692
    },
    {
      "lat": 41.3072114,
      "lng": 28.7892221
    },
    {
      "lat": 41.3114713,
      "lng": 28.7899671
    },
    {
      "lat": 41.3141451,
      "lng": 28.7885467
    },
    {
      "lat": 41.3116265,
      "lng": 28.7903579
    },
    {
      "lat": 41.3067556,
      "lng": 28.7894729
    },
    {
      "lat": 41.3022265,
      "lng": 28.7858367
    },
    {
      "lat": 41.2796197,
      "lng": 28.7812762
    },
    {
      "lat": 41.2761034,
      "lng": 28.7774856
    },
    {
      "lat": 41.2728539,
      "lng": 28.7777225
    },
    {
      "lat": 41.2720972,
      "lng": 28.7762418
    },
    {
      "lat": 41.2701831,
      "lng": 28.7763011
    },
    {
      "lat": 41.2703166,
      "lng": 28.7700822
    },
    {
      "lat": 41.2693818,
      "lng": 28.770023
    },
    {
      "lat": 41.2583853,
      "lng": 28.7748204
    },
    {
      "lat": 41.2577939,
      "lng": 28.7790801
    },
    {
      "lat": 41.2475805,
      "lng": 28.7876244
    },
    {
      "lat": 41.2434252,
      "lng": 28.786703
    },
    {
      "lat": 41.2406691,
      "lng": 28.7885677
    },
    {
      "lat": 41.2369346,
      "lng": 28.788779
    },
    {
      "lat": 41.2336038,
      "lng": 28.7941909
    },
    {
      "lat": 41.229087,
      "lng": 28.7974552
    },
    {
      "lat": 41.2270366,
      "lng": 28.7976933
    },
    {
      "lat": 41.2258318,
      "lng": 28.7960223
    },
    {
      "lat": 41.2231037,
      "lng": 28.7965333
    },
    {
      "lat": 41.2200181,
      "lng": 28.8088621
    },
    {
      "lat": 41.2113276,
      "lng": 28.8151941
    },
    {
      "lat": 41.2107369,
      "lng": 28.8179675
    },
    {
      "lat": 41.2071926,
      "lng": 28.8207791
    },
    {
      "lat": 41.2029988,
      "lng": 28.8192382
    },
    {
      "lat": 41.2010509,
      "lng": 28.8160451
    },
    {
      "lat": 41.1966376,
      "lng": 28.8191492
    },
    {
      "lat": 41.1867962,
      "lng": 28.8178816
    },
    {
      "lat": 41.1825197,
      "lng": 28.8214361
    },
    {
      "lat": 41.1789753,
      "lng": 28.8197615
    },
    {
      "lat": 41.1753677,
      "lng": 28.8198151
    },
    {
      "lat": 41.1755728,
      "lng": 28.8142348
    },
    {
      "lat": 41.1745391,
      "lng": 28.8137165
    },
    {
      "lat": 41.1638961,
      "lng": 28.8137721
    },
    {
      "lat": 41.1597111,
      "lng": 28.8162581
    },
    {
      "lat": 41.1543169,
      "lng": 28.8147315
    },
    {
      "lat": 41.1529024,
      "lng": 28.8163474
    },
    {
      "lat": 41.1429454,
      "lng": 28.81725
    },
    {
      "lat": 41.1411764,
      "lng": 28.8151483
    },
    {
      "lat": 41.1363045,
      "lng": 28.8151956
    },
    {
      "lat": 41.1362807,
      "lng": 28.8111582
    },
    {
      "lat": 41.1378615,
      "lng": 28.8074604
    },
    {
      "lat": 41.1482713,
      "lng": 28.7904145
    },
    {
      "lat": 41.1486759,
      "lng": 28.7808023
    },
    {
      "lat": 41.1391757,
      "lng": 28.7710891
    },
    {
      "lat": 41.1374361,
      "lng": 28.7651071
    },
    {
      "lat": 41.1315478,
      "lng": 28.7577037
    },
    {
      "lat": 41.131414,
      "lng": 28.7495303
    },
    {
      "lat": 41.1337337,
      "lng": 28.7458582
    },
    {
      "lat": 41.1323062,
      "lng": 28.7397578
    },
    {
      "lat": 41.1334661,
      "lng": 28.7374479
    },
    {
      "lat": 41.1360533,
      "lng": 28.7375072
    },
    {
      "lat": 41.1363656,
      "lng": 28.7358488
    },
    {
      "lat": 41.1310063,
      "lng": 28.7338656
    },
    {
      "lat": 41.1253426,
      "lng": 28.7335186
    },
    {
      "lat": 41.1143623,
      "lng": 28.7271563
    },
    {
      "lat": 41.1118349,
      "lng": 28.7217194
    },
    {
      "lat": 41.1117477,
      "lng": 28.7167452
    },
    {
      "lat": 41.1253774,
      "lng": 28.6893294
    },
    {
      "lat": 41.1222822,
      "lng": 28.6817965
    },
    {
      "lat": 41.1158125,
      "lng": 28.6770583
    },
    {
      "lat": 41.1134699,
      "lng": 28.6738748
    },
    {
      "lat": 41.1118055,
      "lng": 28.673716
    },
    {
      "lat": 41.1102436,
      "lng": 28.6780636
    },
    {
      "lat": 41.106832,
      "lng": 28.6682482
    },
    {
      "lat": 41.1038196,
      "lng": 28.66351
    }
  ],
  "Avcılar": [
    {
      "lat": 41.0511465,
      "lng": 28.7402727
    },
    {
      "lat": 41.044572,
      "lng": 28.7397863
    },
    {
      "lat": 40.9801868,
      "lng": 28.7559765
    },
    {
      "lat": 40.9797339,
      "lng": 28.752456
    },
    {
      "lat": 40.9765568,
      "lng": 28.7492384
    },
    {
      "lat": 40.9747205,
      "lng": 28.7444539
    },
    {
      "lat": 40.9705038,
      "lng": 28.7416499
    },
    {
      "lat": 40.9698537,
      "lng": 28.7380251
    },
    {
      "lat": 40.9714443,
      "lng": 28.7353038
    },
    {
      "lat": 40.9715577,
      "lng": 28.7282443
    },
    {
      "lat": 40.9704952,
      "lng": 28.7246611
    },
    {
      "lat": 40.9690352,
      "lng": 28.7254792
    },
    {
      "lat": 40.9690741,
      "lng": 28.7229896
    },
    {
      "lat": 40.9714686,
      "lng": 28.7147045
    },
    {
      "lat": 40.9693057,
      "lng": 28.7179875
    },
    {
      "lat": 40.9726918,
      "lng": 28.7121725
    },
    {
      "lat": 40.9737437,
      "lng": 28.6995422
    },
    {
      "lat": 40.9761603,
      "lng": 28.6986977
    },
    {
      "lat": 40.9770312,
      "lng": 28.7000855
    },
    {
      "lat": 40.9792122,
      "lng": 28.7000602
    },
    {
      "lat": 40.9858267,
      "lng": 28.6947119
    },
    {
      "lat": 40.9899972,
      "lng": 28.6878508
    },
    {
      "lat": 40.9989818,
      "lng": 28.6843921
    },
    {
      "lat": 41.0011837,
      "lng": 28.6843052
    },
    {
      "lat": 41.0022492,
      "lng": 28.6878592
    },
    {
      "lat": 40.9998282,
      "lng": 28.6921102
    },
    {
      "lat": 41.0000752,
      "lng": 28.698349
    },
    {
      "lat": 41.0057395,
      "lng": 28.6991765
    },
    {
      "lat": 41.0094053,
      "lng": 28.7018986
    },
    {
      "lat": 41.0124465,
      "lng": 28.6967452
    },
    {
      "lat": 41.0155129,
      "lng": 28.7002285
    },
    {
      "lat": 41.02876,
      "lng": 28.7018894
    },
    {
      "lat": 41.0292482,
      "lng": 28.6972203
    },
    {
      "lat": 41.0314372,
      "lng": 28.6963457
    },
    {
      "lat": 41.0317593,
      "lng": 28.691017
    },
    {
      "lat": 41.0363283,
      "lng": 28.6906028
    },
    {
      "lat": 41.0416045,
      "lng": 28.6971527
    },
    {
      "lat": 41.043073,
      "lng": 28.6906455
    },
    {
      "lat": 41.0474064,
      "lng": 28.6897495
    },
    {
      "lat": 41.0550028,
      "lng": 28.6823155
    },
    {
      "lat": 41.0599517,
      "lng": 28.7010686
    },
    {
      "lat": 41.0645083,
      "lng": 28.6993195
    },
    {
      "lat": 41.0659134,
      "lng": 28.7003167
    },
    {
      "lat": 41.0717772,
      "lng": 28.7000597
    },
    {
      "lat": 41.0759975,
      "lng": 28.6985682
    },
    {
      "lat": 41.0821736,
      "lng": 28.6938643
    },
    {
      "lat": 41.0922816,
      "lng": 28.6909783
    },
    {
      "lat": 41.0961061,
      "lng": 28.6925447
    },
    {
      "lat": 41.1004235,
      "lng": 28.6924803
    },
    {
      "lat": 41.1042056,
      "lng": 28.6913405
    },
    {
      "lat": 41.1060842,
      "lng": 28.6893034
    },
    {
      "lat": 41.1011469,
      "lng": 28.6977928
    },
    {
      "lat": 41.0903167,
      "lng": 28.706193
    },
    {
      "lat": 41.0879637,
      "lng": 28.7058055
    },
    {
      "lat": 41.0715261,
      "lng": 28.7261152
    },
    {
      "lat": 41.0667619,
      "lng": 28.7291354
    },
    {
      "lat": 41.065132,
      "lng": 28.7328798
    },
    {
      "lat": 41.0641208,
      "lng": 28.7319571
    },
    {
      "lat": 41.0621875,
      "lng": 28.7359321
    },
    {
      "lat": 41.0636251,
      "lng": 28.742852
    },
    {
      "lat": 41.062082,
      "lng": 28.7443371
    },
    {
      "lat": 41.0591214,
      "lng": 28.7452733
    },
    {
      "lat": 41.0584204,
      "lng": 28.7436628
    },
    {
      "lat": 41.0515072,
      "lng": 28.7403778
    }
  ],
  "Bahçelievler": [
    {
      "lat": 41.027182,
      "lng": 28.8109991
    },
    {
      "lat": 41.0234229,
      "lng": 28.8153903
    },
    {
      "lat": 41.0197781,
      "lng": 28.8228604
    },
    {
      "lat": 41.0203317,
      "lng": 28.8271045
    },
    {
      "lat": 41.0221209,
      "lng": 28.8281856
    },
    {
      "lat": 41.0236683,
      "lng": 28.8379871
    },
    {
      "lat": 41.0220604,
      "lng": 28.8393177
    },
    {
      "lat": 41.0214024,
      "lng": 28.8443264
    },
    {
      "lat": 41.0242509,
      "lng": 28.8475377
    },
    {
      "lat": 41.0214301,
      "lng": 28.8484567
    },
    {
      "lat": 41.0211241,
      "lng": 28.8545948
    },
    {
      "lat": 41.0191368,
      "lng": 28.8584705
    },
    {
      "lat": 41.0202588,
      "lng": 28.858435
    },
    {
      "lat": 41.0062437,
      "lng": 28.8706019
    },
    {
      "lat": 41.0081175,
      "lng": 28.8746724
    },
    {
      "lat": 41.0163942,
      "lng": 28.8794126
    },
    {
      "lat": 41.0165304,
      "lng": 28.8808028
    },
    {
      "lat": 41.0062398,
      "lng": 28.8814773
    },
    {
      "lat": 41.001414,
      "lng": 28.8848379
    },
    {
      "lat": 40.9921525,
      "lng": 28.85392
    },
    {
      "lat": 40.9931186,
      "lng": 28.8213057
    },
    {
      "lat": 40.9950138,
      "lng": 28.8201583
    },
    {
      "lat": 40.9955354,
      "lng": 28.8162176
    },
    {
      "lat": 41.0005848,
      "lng": 28.8117338
    },
    {
      "lat": 41.0026132,
      "lng": 28.8120146
    },
    {
      "lat": 41.0077295,
      "lng": 28.809046
    },
    {
      "lat": 41.0150551,
      "lng": 28.8082437
    },
    {
      "lat": 41.015537,
      "lng": 28.8061208
    },
    {
      "lat": 41.027953,
      "lng": 28.8083935
    },
    {
      "lat": 41.0274715,
      "lng": 28.8098168
    }
  ],
  "Bakırköy": [
    {
      "lat": 40.9583308,
      "lng": 28.8393283
    },
    {
      "lat": 40.9569602,
      "lng": 28.8387598
    },
    {
      "lat": 40.9576083,
      "lng": 28.8356806
    },
    {
      "lat": 40.9568335,
      "lng": 28.8347961
    },
    {
      "lat": 40.9561542,
      "lng": 28.8356915
    },
    {
      "lat": 40.9567119,
      "lng": 28.8345871
    },
    {
      "lat": 40.9546665,
      "lng": 28.8300143
    },
    {
      "lat": 40.9560098,
      "lng": 28.828802
    },
    {
      "lat": 40.9557853,
      "lng": 28.8261853
    },
    {
      "lat": 40.9564011,
      "lng": 28.8271724
    },
    {
      "lat": 40.9571789,
      "lng": 28.8255309
    },
    {
      "lat": 40.9559661,
      "lng": 28.8245588
    },
    {
      "lat": 40.9572357,
      "lng": 28.8239323
    },
    {
      "lat": 40.9569845,
      "lng": 28.8226555
    },
    {
      "lat": 40.9552424,
      "lng": 28.8221513
    },
    {
      "lat": 40.9552424,
      "lng": 28.825327
    },
    {
      "lat": 40.9545213,
      "lng": 28.8235782
    },
    {
      "lat": 40.9553715,
      "lng": 28.8141893
    },
    {
      "lat": 40.9570568,
      "lng": 28.8117968
    },
    {
      "lat": 40.9560035,
      "lng": 28.8107024
    },
    {
      "lat": 40.9612862,
      "lng": 28.8052054
    },
    {
      "lat": 40.9637742,
      "lng": 28.7986201
    },
    {
      "lat": 40.9680015,
      "lng": 28.7939053
    },
    {
      "lat": 40.9769213,
      "lng": 28.7751284
    },
    {
      "lat": 40.9824936,
      "lng": 28.7757386
    },
    {
      "lat": 40.9865507,
      "lng": 28.7734523
    },
    {
      "lat": 40.9854688,
      "lng": 28.7834439
    },
    {
      "lat": 40.9866443,
      "lng": 28.7885011
    },
    {
      "lat": 40.9891783,
      "lng": 28.7923865
    },
    {
      "lat": 40.9862245,
      "lng": 28.7990171
    },
    {
      "lat": 40.9842598,
      "lng": 28.8006917
    },
    {
      "lat": 40.9850366,
      "lng": 28.8020416
    },
    {
      "lat": 40.9899091,
      "lng": 28.8009484
    },
    {
      "lat": 40.9897842,
      "lng": 28.7994318
    },
    {
      "lat": 40.9931907,
      "lng": 28.7990808
    },
    {
      "lat": 40.9928463,
      "lng": 28.7977966
    },
    {
      "lat": 40.9963806,
      "lng": 28.7970395
    },
    {
      "lat": 40.9980023,
      "lng": 28.7975907
    },
    {
      "lat": 41.0005109,
      "lng": 28.8031143
    },
    {
      "lat": 40.9995644,
      "lng": 28.8103968
    },
    {
      "lat": 40.9950399,
      "lng": 28.8152088
    },
    {
      "lat": 40.9932589,
      "lng": 28.8199167
    },
    {
      "lat": 40.9916473,
      "lng": 28.8489511
    },
    {
      "lat": 40.9921525,
      "lng": 28.85392
    },
    {
      "lat": 41.0031976,
      "lng": 28.8904885
    },
    {
      "lat": 41.0066949,
      "lng": 28.8959518
    },
    {
      "lat": 40.9998184,
      "lng": 28.8918508
    },
    {
      "lat": 40.9956265,
      "lng": 28.8941944
    },
    {
      "lat": 40.9826248,
      "lng": 28.8898077
    },
    {
      "lat": 40.9778954,
      "lng": 28.8909251
    },
    {
      "lat": 40.9799187,
      "lng": 28.8906689
    },
    {
      "lat": 40.9797162,
      "lng": 28.8893064
    },
    {
      "lat": 40.9737014,
      "lng": 28.877952
    },
    {
      "lat": 40.9742093,
      "lng": 28.8768248
    },
    {
      "lat": 40.9723512,
      "lng": 28.8784905
    },
    {
      "lat": 40.9715951,
      "lng": 28.8774955
    },
    {
      "lat": 40.9725688,
      "lng": 28.8762532
    },
    {
      "lat": 40.9701712,
      "lng": 28.8730365
    },
    {
      "lat": 40.9691816,
      "lng": 28.8743754
    },
    {
      "lat": 40.972385,
      "lng": 28.8796786
    },
    {
      "lat": 40.9687463,
      "lng": 28.8748466
    },
    {
      "lat": 40.9737161,
      "lng": 28.8657968
    },
    {
      "lat": 40.9743891,
      "lng": 28.851804
    },
    {
      "lat": 40.9721332,
      "lng": 28.8492666
    },
    {
      "lat": 40.9700999,
      "lng": 28.8519273
    },
    {
      "lat": 40.9719671,
      "lng": 28.8491003
    },
    {
      "lat": 40.969551,
      "lng": 28.851407
    },
    {
      "lat": 40.9716188,
      "lng": 28.8487543
    },
    {
      "lat": 40.9707034,
      "lng": 28.8467292
    },
    {
      "lat": 40.9678004,
      "lng": 28.845071
    },
    {
      "lat": 40.9668623,
      "lng": 28.8462502
    },
    {
      "lat": 40.9583862,
      "lng": 28.8394142
    }
  ],
  "Bayrampaşa": [
    {
      "lat": 41.056286,
      "lng": 28.8860126
    },
    {
      "lat": 41.0622748,
      "lng": 28.8846897
    },
    {
      "lat": 41.0710557,
      "lng": 28.878437
    },
    {
      "lat": 41.0772926,
      "lng": 28.8787208
    },
    {
      "lat": 41.0693637,
      "lng": 28.8943689
    },
    {
      "lat": 41.0650328,
      "lng": 28.9004241
    },
    {
      "lat": 41.0600168,
      "lng": 28.9031032
    },
    {
      "lat": 41.0554936,
      "lng": 28.909442
    },
    {
      "lat": 41.0504492,
      "lng": 28.911665
    },
    {
      "lat": 41.04237,
      "lng": 28.918513
    },
    {
      "lat": 41.0430248,
      "lng": 28.9156154
    },
    {
      "lat": 41.0391004,
      "lng": 28.9165062
    },
    {
      "lat": 41.03104,
      "lng": 28.9212489
    },
    {
      "lat": 41.0285575,
      "lng": 28.9241806
    },
    {
      "lat": 41.0258371,
      "lng": 28.9199497
    },
    {
      "lat": 41.0324976,
      "lng": 28.9119201
    },
    {
      "lat": 41.0277257,
      "lng": 28.8990696
    },
    {
      "lat": 41.0353931,
      "lng": 28.8951166
    },
    {
      "lat": 41.0378265,
      "lng": 28.8888866
    },
    {
      "lat": 41.0433034,
      "lng": 28.8850632
    },
    {
      "lat": 41.0543604,
      "lng": 28.8859219
    }
  ],
  "Bağcılar": [
    {
      "lat": 41.0712382,
      "lng": 28.8148433
    },
    {
      "lat": 41.0722211,
      "lng": 28.8153931
    },
    {
      "lat": 41.0701073,
      "lng": 28.8299951
    },
    {
      "lat": 41.0650259,
      "lng": 28.8435746
    },
    {
      "lat": 41.0662364,
      "lng": 28.8472559
    },
    {
      "lat": 41.0721677,
      "lng": 28.8537226
    },
    {
      "lat": 41.0714138,
      "lng": 28.8602661
    },
    {
      "lat": 41.0669774,
      "lng": 28.8563007
    },
    {
      "lat": 41.0543062,
      "lng": 28.8547557
    },
    {
      "lat": 41.0540765,
      "lng": 28.8566528
    },
    {
      "lat": 41.048597,
      "lng": 28.8598474
    },
    {
      "lat": 41.0427262,
      "lng": 28.8593461
    },
    {
      "lat": 41.040265,
      "lng": 28.8611078
    },
    {
      "lat": 41.0384458,
      "lng": 28.8712219
    },
    {
      "lat": 41.027944,
      "lng": 28.8725917
    },
    {
      "lat": 41.029813,
      "lng": 28.8630936
    },
    {
      "lat": 41.0287282,
      "lng": 28.8590939
    },
    {
      "lat": 41.0255852,
      "lng": 28.8595031
    },
    {
      "lat": 41.0190518,
      "lng": 28.8631331
    },
    {
      "lat": 41.0175556,
      "lng": 28.8601491
    },
    {
      "lat": 41.0202588,
      "lng": 28.858435
    },
    {
      "lat": 41.0191368,
      "lng": 28.8584705
    },
    {
      "lat": 41.0211241,
      "lng": 28.8545948
    },
    {
      "lat": 41.0214301,
      "lng": 28.8484567
    },
    {
      "lat": 41.0242509,
      "lng": 28.8475377
    },
    {
      "lat": 41.0214024,
      "lng": 28.8443264
    },
    {
      "lat": 41.0220604,
      "lng": 28.8393177
    },
    {
      "lat": 41.0236683,
      "lng": 28.8379871
    },
    {
      "lat": 41.0221209,
      "lng": 28.8281856
    },
    {
      "lat": 41.0203317,
      "lng": 28.8271045
    },
    {
      "lat": 41.0197781,
      "lng": 28.8228604
    },
    {
      "lat": 41.0243951,
      "lng": 28.8139891
    },
    {
      "lat": 41.027182,
      "lng": 28.8109991
    },
    {
      "lat": 41.0375949,
      "lng": 28.8107326
    },
    {
      "lat": 41.0465023,
      "lng": 28.8079843
    },
    {
      "lat": 41.0703541,
      "lng": 28.8143868
    }
  ],
  "Başakşehir": [
    {
      "lat": 41.1029934,
      "lng": 28.6950929
    },
    {
      "lat": 41.1060842,
      "lng": 28.6893034
    },
    {
      "lat": 41.1042056,
      "lng": 28.6913405
    },
    {
      "lat": 41.1004235,
      "lng": 28.6924803
    },
    {
      "lat": 41.0961061,
      "lng": 28.6925447
    },
    {
      "lat": 41.0922816,
      "lng": 28.6909783
    },
    {
      "lat": 41.0821736,
      "lng": 28.6938643
    },
    {
      "lat": 41.0759975,
      "lng": 28.6985682
    },
    {
      "lat": 41.0717772,
      "lng": 28.7000597
    },
    {
      "lat": 41.0659134,
      "lng": 28.7003167
    },
    {
      "lat": 41.0645083,
      "lng": 28.6993195
    },
    {
      "lat": 41.0599517,
      "lng": 28.7010686
    },
    {
      "lat": 41.0577969,
      "lng": 28.6915751
    },
    {
      "lat": 41.0613954,
      "lng": 28.6859752
    },
    {
      "lat": 41.0645578,
      "lng": 28.6726049
    },
    {
      "lat": 41.0761728,
      "lng": 28.655159
    },
    {
      "lat": 41.0861906,
      "lng": 28.6515214
    },
    {
      "lat": 41.0914202,
      "lng": 28.6460767
    },
    {
      "lat": 41.0951793,
      "lng": 28.6444854
    },
    {
      "lat": 41.0981109,
      "lng": 28.6395951
    },
    {
      "lat": 41.1035755,
      "lng": 28.6430789
    },
    {
      "lat": 41.1014765,
      "lng": 28.6456678
    },
    {
      "lat": 41.0997471,
      "lng": 28.652701
    },
    {
      "lat": 41.1001376,
      "lng": 28.6561066
    },
    {
      "lat": 41.0987429,
      "lng": 28.6573652
    },
    {
      "lat": 41.0993008,
      "lng": 28.6589939
    },
    {
      "lat": 41.106832,
      "lng": 28.6682482
    },
    {
      "lat": 41.1102436,
      "lng": 28.6780636
    },
    {
      "lat": 41.1118055,
      "lng": 28.673716
    },
    {
      "lat": 41.1134699,
      "lng": 28.6738748
    },
    {
      "lat": 41.1158125,
      "lng": 28.6770583
    },
    {
      "lat": 41.1222822,
      "lng": 28.6817965
    },
    {
      "lat": 41.1253774,
      "lng": 28.6893294
    },
    {
      "lat": 41.1117477,
      "lng": 28.7167452
    },
    {
      "lat": 41.1118349,
      "lng": 28.7217194
    },
    {
      "lat": 41.1143623,
      "lng": 28.7271563
    },
    {
      "lat": 41.1253426,
      "lng": 28.7335186
    },
    {
      "lat": 41.1310063,
      "lng": 28.7338656
    },
    {
      "lat": 41.1363656,
      "lng": 28.7358488
    },
    {
      "lat": 41.1360533,
      "lng": 28.7375072
    },
    {
      "lat": 41.1334661,
      "lng": 28.7374479
    },
    {
      "lat": 41.1323062,
      "lng": 28.7397578
    },
    {
      "lat": 41.1337337,
      "lng": 28.7458582
    },
    {
      "lat": 41.131414,
      "lng": 28.7495303
    },
    {
      "lat": 41.1315478,
      "lng": 28.7577037
    },
    {
      "lat": 41.1374361,
      "lng": 28.7651071
    },
    {
      "lat": 41.1391757,
      "lng": 28.7710891
    },
    {
      "lat": 41.1476501,
      "lng": 28.7795586
    },
    {
      "lat": 41.1489881,
      "lng": 28.7823422
    },
    {
      "lat": 41.1482713,
      "lng": 28.7904145
    },
    {
      "lat": 41.1363492,
      "lng": 28.8109062
    },
    {
      "lat": 41.1354711,
      "lng": 28.8249326
    },
    {
      "lat": 41.1334533,
      "lng": 28.8245247
    },
    {
      "lat": 41.1298603,
      "lng": 28.8281592
    },
    {
      "lat": 41.1190494,
      "lng": 28.8452476
    },
    {
      "lat": 41.1128866,
      "lng": 28.8450761
    },
    {
      "lat": 41.1104649,
      "lng": 28.8484986
    },
    {
      "lat": 41.1077297,
      "lng": 28.8499877
    },
    {
      "lat": 41.1023204,
      "lng": 28.8506062
    },
    {
      "lat": 41.0934124,
      "lng": 28.8461444
    },
    {
      "lat": 41.0833435,
      "lng": 28.8431423
    },
    {
      "lat": 41.0713564,
      "lng": 28.8365237
    },
    {
      "lat": 41.0688498,
      "lng": 28.8337771
    },
    {
      "lat": 41.0722211,
      "lng": 28.8153931
    },
    {
      "lat": 41.0686836,
      "lng": 28.8134752
    },
    {
      "lat": 41.0654474,
      "lng": 28.8137784
    },
    {
      "lat": 41.061291,
      "lng": 28.8116116
    },
    {
      "lat": 41.0612226,
      "lng": 28.8103122
    },
    {
      "lat": 41.0641088,
      "lng": 28.7909668
    },
    {
      "lat": 41.0609664,
      "lng": 28.7543808
    },
    {
      "lat": 41.062082,
      "lng": 28.7443371
    },
    {
      "lat": 41.0636251,
      "lng": 28.742852
    },
    {
      "lat": 41.0621875,
      "lng": 28.7359321
    },
    {
      "lat": 41.0641208,
      "lng": 28.7319571
    },
    {
      "lat": 41.065132,
      "lng": 28.7328798
    },
    {
      "lat": 41.0667619,
      "lng": 28.7291354
    },
    {
      "lat": 41.0715261,
      "lng": 28.7261152
    },
    {
      "lat": 41.0879637,
      "lng": 28.7058055
    },
    {
      "lat": 41.0903167,
      "lng": 28.706193
    },
    {
      "lat": 41.1011469,
      "lng": 28.6977928
    }
  ],
  "Beylikdüzü": [
    {
      "lat": 40.9916961,
      "lng": 28.6126486
    },
    {
      "lat": 41.0031476,
      "lng": 28.6195554
    },
    {
      "lat": 41.0097129,
      "lng": 28.6258419
    },
    {
      "lat": 41.0167152,
      "lng": 28.6264259
    },
    {
      "lat": 41.0163711,
      "lng": 28.6317508
    },
    {
      "lat": 41.0185131,
      "lng": 28.6334213
    },
    {
      "lat": 41.0068807,
      "lng": 28.6640744
    },
    {
      "lat": 41.0057106,
      "lng": 28.6807859
    },
    {
      "lat": 41.0038257,
      "lng": 28.6859345
    },
    {
      "lat": 41.0022492,
      "lng": 28.6878592
    },
    {
      "lat": 41.0011837,
      "lng": 28.6843052
    },
    {
      "lat": 40.9989818,
      "lng": 28.6843921
    },
    {
      "lat": 40.9904405,
      "lng": 28.6876118
    },
    {
      "lat": 40.9858267,
      "lng": 28.6947119
    },
    {
      "lat": 40.9792122,
      "lng": 28.7000602
    },
    {
      "lat": 40.9770312,
      "lng": 28.7000855
    },
    {
      "lat": 40.9761603,
      "lng": 28.6986977
    },
    {
      "lat": 40.9729984,
      "lng": 28.6996388
    },
    {
      "lat": 40.9732914,
      "lng": 28.6968175
    },
    {
      "lat": 40.9724557,
      "lng": 28.6952507
    },
    {
      "lat": 40.9709004,
      "lng": 28.6952292
    },
    {
      "lat": 40.9722775,
      "lng": 28.6950254
    },
    {
      "lat": 40.9720021,
      "lng": 28.6908519
    },
    {
      "lat": 40.970163,
      "lng": 28.687025
    },
    {
      "lat": 40.9685819,
      "lng": 28.6868523
    },
    {
      "lat": 40.9687607,
      "lng": 28.6847543
    },
    {
      "lat": 40.9628532,
      "lng": 28.6845484
    },
    {
      "lat": 40.966814,
      "lng": 28.6837407
    },
    {
      "lat": 40.9667223,
      "lng": 28.6819192
    },
    {
      "lat": 40.962927,
      "lng": 28.6819245
    },
    {
      "lat": 40.9665907,
      "lng": 28.6815021
    },
    {
      "lat": 40.9664911,
      "lng": 28.6799975
    },
    {
      "lat": 40.9633137,
      "lng": 28.6798761
    },
    {
      "lat": 40.9679023,
      "lng": 28.6785826
    },
    {
      "lat": 40.9628016,
      "lng": 28.6784136
    },
    {
      "lat": 40.9659101,
      "lng": 28.6778126
    },
    {
      "lat": 40.965947,
      "lng": 28.6761383
    },
    {
      "lat": 40.9613096,
      "lng": 28.6766082
    },
    {
      "lat": 40.9648256,
      "lng": 28.6758802
    },
    {
      "lat": 40.9645398,
      "lng": 28.6743696
    },
    {
      "lat": 40.9613981,
      "lng": 28.6745822
    },
    {
      "lat": 40.9613278,
      "lng": 28.6726392
    },
    {
      "lat": 40.9640085,
      "lng": 28.67239
    },
    {
      "lat": 40.9637867,
      "lng": 28.670832
    },
    {
      "lat": 40.9612765,
      "lng": 28.6708809
    },
    {
      "lat": 40.9636551,
      "lng": 28.6705508
    },
    {
      "lat": 40.9632077,
      "lng": 28.6690516
    },
    {
      "lat": 40.9595555,
      "lng": 28.6691674
    },
    {
      "lat": 40.9578129,
      "lng": 28.6726871
    },
    {
      "lat": 40.9571644,
      "lng": 28.6718844
    },
    {
      "lat": 40.9579003,
      "lng": 28.6669044
    },
    {
      "lat": 40.9607815,
      "lng": 28.6668036
    },
    {
      "lat": 40.9618133,
      "lng": 28.6575826
    },
    {
      "lat": 40.9610324,
      "lng": 28.6635184
    },
    {
      "lat": 40.9612128,
      "lng": 28.6648026
    },
    {
      "lat": 40.9626618,
      "lng": 28.664881
    },
    {
      "lat": 40.9636321,
      "lng": 28.6579755
    },
    {
      "lat": 40.9630832,
      "lng": 28.6540697
    },
    {
      "lat": 40.96057,
      "lng": 28.6575415
    },
    {
      "lat": 40.9628109,
      "lng": 28.6521354
    },
    {
      "lat": 40.960693,
      "lng": 28.62244
    },
    {
      "lat": 40.9618205,
      "lng": 28.6154652
    },
    {
      "lat": 40.9653331,
      "lng": 28.6064579
    },
    {
      "lat": 40.9641514,
      "lng": 28.6019233
    },
    {
      "lat": 40.9666225,
      "lng": 28.5981499
    },
    {
      "lat": 40.9655105,
      "lng": 28.5972481
    },
    {
      "lat": 40.9641053,
      "lng": 28.600309
    },
    {
      "lat": 40.9653477,
      "lng": 28.5971182
    },
    {
      "lat": 40.9642065,
      "lng": 28.5963766
    },
    {
      "lat": 40.9623866,
      "lng": 28.6004286
    },
    {
      "lat": 40.9628978,
      "lng": 28.6020307
    },
    {
      "lat": 40.9620733,
      "lng": 28.6002579
    },
    {
      "lat": 40.9638763,
      "lng": 28.5962109
    },
    {
      "lat": 40.9677482,
      "lng": 28.5982252
    },
    {
      "lat": 40.9697303,
      "lng": 28.5974002
    },
    {
      "lat": 40.9678572,
      "lng": 28.5986457
    },
    {
      "lat": 40.9688347,
      "lng": 28.5991382
    },
    {
      "lat": 40.9735744,
      "lng": 28.5948521
    },
    {
      "lat": 40.980659,
      "lng": 28.599046
    },
    {
      "lat": 40.988144,
      "lng": 28.596178
    },
    {
      "lat": 40.9970265,
      "lng": 28.5969977
    },
    {
      "lat": 40.9980361,
      "lng": 28.6016603
    },
    {
      "lat": 40.9963423,
      "lng": 28.6026961
    },
    {
      "lat": 40.9975246,
      "lng": 28.605012
    },
    {
      "lat": 40.9932322,
      "lng": 28.6092207
    },
    {
      "lat": 40.9917093,
      "lng": 28.6124853
    }
  ],
  "Esenler": [
    {
      "lat": 41.0339974,
      "lng": 28.8854573
    },
    {
      "lat": 41.0318455,
      "lng": 28.8764859
    },
    {
      "lat": 41.0384821,
      "lng": 28.8725399
    },
    {
      "lat": 41.040265,
      "lng": 28.8611078
    },
    {
      "lat": 41.0427262,
      "lng": 28.8593461
    },
    {
      "lat": 41.0483265,
      "lng": 28.8599313
    },
    {
      "lat": 41.0540765,
      "lng": 28.8566528
    },
    {
      "lat": 41.0543062,
      "lng": 28.8547557
    },
    {
      "lat": 41.0603354,
      "lng": 28.8547578
    },
    {
      "lat": 41.0669774,
      "lng": 28.8563007
    },
    {
      "lat": 41.0714138,
      "lng": 28.8602661
    },
    {
      "lat": 41.0721677,
      "lng": 28.8537226
    },
    {
      "lat": 41.0662364,
      "lng": 28.8472559
    },
    {
      "lat": 41.0650259,
      "lng": 28.8435746
    },
    {
      "lat": 41.0688498,
      "lng": 28.8337771
    },
    {
      "lat": 41.0722349,
      "lng": 28.8373502
    },
    {
      "lat": 41.0833435,
      "lng": 28.8431423
    },
    {
      "lat": 41.0934124,
      "lng": 28.8461444
    },
    {
      "lat": 41.1016721,
      "lng": 28.8505888
    },
    {
      "lat": 41.1077297,
      "lng": 28.8499877
    },
    {
      "lat": 41.0908415,
      "lng": 28.8631231
    },
    {
      "lat": 41.0858391,
      "lng": 28.8703798
    },
    {
      "lat": 41.0772926,
      "lng": 28.8787208
    },
    {
      "lat": 41.0710557,
      "lng": 28.878437
    },
    {
      "lat": 41.0594624,
      "lng": 28.8857371
    },
    {
      "lat": 41.0437717,
      "lng": 28.8848592
    },
    {
      "lat": 41.0382037,
      "lng": 28.8884334
    },
    {
      "lat": 41.0356167,
      "lng": 28.8947653
    },
    {
      "lat": 41.0335979,
      "lng": 28.8965568
    },
    {
      "lat": 41.0292919,
      "lng": 28.8987745
    },
    {
      "lat": 41.0209397,
      "lng": 28.9005899
    },
    {
      "lat": 41.01932,
      "lng": 28.8991387
    },
    {
      "lat": 41.0174142,
      "lng": 28.8867534
    },
    {
      "lat": 41.0207747,
      "lng": 28.887326
    },
    {
      "lat": 41.0226141,
      "lng": 28.8854227
    },
    {
      "lat": 41.0291007,
      "lng": 28.8908825
    },
    {
      "lat": 41.0336414,
      "lng": 28.8857421
    }
  ],
  "Esenyurt": [
    {
      "lat": 41.075888,
      "lng": 28.655587
    },
    {
      "lat": 41.0645578,
      "lng": 28.6726049
    },
    {
      "lat": 41.0625538,
      "lng": 28.682601
    },
    {
      "lat": 41.0587187,
      "lng": 28.6911405
    },
    {
      "lat": 41.0577969,
      "lng": 28.6915751
    },
    {
      "lat": 41.0550028,
      "lng": 28.6823155
    },
    {
      "lat": 41.0474064,
      "lng": 28.6897495
    },
    {
      "lat": 41.043073,
      "lng": 28.6906455
    },
    {
      "lat": 41.0416045,
      "lng": 28.6971527
    },
    {
      "lat": 41.0363283,
      "lng": 28.6906028
    },
    {
      "lat": 41.0317593,
      "lng": 28.691017
    },
    {
      "lat": 41.0314372,
      "lng": 28.6963457
    },
    {
      "lat": 41.0292482,
      "lng": 28.6972203
    },
    {
      "lat": 41.02876,
      "lng": 28.7018894
    },
    {
      "lat": 41.0155129,
      "lng": 28.7002285
    },
    {
      "lat": 41.0124465,
      "lng": 28.6967452
    },
    {
      "lat": 41.0094053,
      "lng": 28.7018986
    },
    {
      "lat": 41.0057395,
      "lng": 28.6991765
    },
    {
      "lat": 41.0000752,
      "lng": 28.698349
    },
    {
      "lat": 41.0001071,
      "lng": 28.6910984
    },
    {
      "lat": 41.0055512,
      "lng": 28.681824
    },
    {
      "lat": 41.0068807,
      "lng": 28.6640744
    },
    {
      "lat": 41.0210158,
      "lng": 28.6288213
    },
    {
      "lat": 41.0250326,
      "lng": 28.6284934
    },
    {
      "lat": 41.0348983,
      "lng": 28.6233609
    },
    {
      "lat": 41.0437759,
      "lng": 28.6276988
    },
    {
      "lat": 41.0534159,
      "lng": 28.6279518
    },
    {
      "lat": 41.066886,
      "lng": 28.6207986
    },
    {
      "lat": 41.0695321,
      "lng": 28.6207408
    },
    {
      "lat": 41.0799931,
      "lng": 28.6258617
    },
    {
      "lat": 41.0840167,
      "lng": 28.6293341
    },
    {
      "lat": 41.0855094,
      "lng": 28.628515
    },
    {
      "lat": 41.0856899,
      "lng": 28.6303674
    },
    {
      "lat": 41.0887553,
      "lng": 28.6335702
    },
    {
      "lat": 41.0950118,
      "lng": 28.6355939
    },
    {
      "lat": 41.0960169,
      "lng": 28.6392616
    },
    {
      "lat": 41.0981109,
      "lng": 28.6385392
    },
    {
      "lat": 41.0951793,
      "lng": 28.6444854
    },
    {
      "lat": 41.0914202,
      "lng": 28.6460767
    },
    {
      "lat": 41.0861906,
      "lng": 28.6515214
    },
    {
      "lat": 41.0761728,
      "lng": 28.655159
    }
  ],
  "Eyüpsultan": [
    {
      "lat": 41.1627541,
      "lng": 28.9521976
    },
    {
      "lat": 41.1604662,
      "lng": 28.9520143
    },
    {
      "lat": 41.1604223,
      "lng": 28.9578527
    },
    {
      "lat": 41.1580046,
      "lng": 28.9570353
    },
    {
      "lat": 41.1566859,
      "lng": 28.9593123
    },
    {
      "lat": 41.1581365,
      "lng": 28.96807
    },
    {
      "lat": 41.1574772,
      "lng": 28.9713979
    },
    {
      "lat": 41.1534329,
      "lng": 28.9757767
    },
    {
      "lat": 41.1473009,
      "lng": 28.9761385
    },
    {
      "lat": 41.140435,
      "lng": 28.9688745
    },
    {
      "lat": 41.1362476,
      "lng": 28.9669315
    },
    {
      "lat": 41.1341988,
      "lng": 28.9632547
    },
    {
      "lat": 41.1334558,
      "lng": 28.9651678
    },
    {
      "lat": 41.1319248,
      "lng": 28.9650482
    },
    {
      "lat": 41.127219,
      "lng": 28.9596675
    },
    {
      "lat": 41.1241116,
      "lng": 28.9590099
    },
    {
      "lat": 41.1174234,
      "lng": 28.9624177
    },
    {
      "lat": 41.1133472,
      "lng": 28.9585316
    },
    {
      "lat": 41.108233,
      "lng": 28.965497
    },
    {
      "lat": 41.1056604,
      "lng": 28.960205
    },
    {
      "lat": 41.1048578,
      "lng": 28.9538742
    },
    {
      "lat": 41.1006095,
      "lng": 28.9540976
    },
    {
      "lat": 41.0998091,
      "lng": 28.9572787
    },
    {
      "lat": 41.0919178,
      "lng": 28.967278
    },
    {
      "lat": 41.0865251,
      "lng": 28.9679281
    },
    {
      "lat": 41.085469,
      "lng": 28.963995
    },
    {
      "lat": 41.0829742,
      "lng": 28.9628711
    },
    {
      "lat": 41.0803378,
      "lng": 28.9636248
    },
    {
      "lat": 41.0739921,
      "lng": 28.9568664
    },
    {
      "lat": 41.0681037,
      "lng": 28.9553767
    },
    {
      "lat": 41.063406,
      "lng": 28.9469897
    },
    {
      "lat": 41.0647797,
      "lng": 28.943802
    },
    {
      "lat": 41.0568584,
      "lng": 28.9465057
    },
    {
      "lat": 41.0550792,
      "lng": 28.9387232
    },
    {
      "lat": 41.0521701,
      "lng": 28.9356772
    },
    {
      "lat": 41.0497396,
      "lng": 28.9351528
    },
    {
      "lat": 41.0468035,
      "lng": 28.938213
    },
    {
      "lat": 41.0435022,
      "lng": 28.9389855
    },
    {
      "lat": 41.0407646,
      "lng": 28.944566
    },
    {
      "lat": 41.0378873,
      "lng": 28.9393804
    },
    {
      "lat": 41.033317,
      "lng": 28.9400293
    },
    {
      "lat": 41.0314669,
      "lng": 28.9361881
    },
    {
      "lat": 41.0243619,
      "lng": 28.9296475
    },
    {
      "lat": 41.03104,
      "lng": 28.9212489
    },
    {
      "lat": 41.0391004,
      "lng": 28.9165062
    },
    {
      "lat": 41.0430248,
      "lng": 28.9156154
    },
    {
      "lat": 41.04237,
      "lng": 28.918513
    },
    {
      "lat": 41.0516259,
      "lng": 28.9109414
    },
    {
      "lat": 41.0526622,
      "lng": 28.9147319
    },
    {
      "lat": 41.055436,
      "lng": 28.9164713
    },
    {
      "lat": 41.0534235,
      "lng": 28.9221353
    },
    {
      "lat": 41.0558913,
      "lng": 28.9238392
    },
    {
      "lat": 41.0545494,
      "lng": 28.9243224
    },
    {
      "lat": 41.0557798,
      "lng": 28.9257889
    },
    {
      "lat": 41.0542754,
      "lng": 28.927159
    },
    {
      "lat": 41.0561786,
      "lng": 28.9270869
    },
    {
      "lat": 41.0557436,
      "lng": 28.9300674
    },
    {
      "lat": 41.0578424,
      "lng": 28.9330812
    },
    {
      "lat": 41.0566406,
      "lng": 28.9354583
    },
    {
      "lat": 41.057793,
      "lng": 28.9382791
    },
    {
      "lat": 41.0595277,
      "lng": 28.9391967
    },
    {
      "lat": 41.0593281,
      "lng": 28.9366281
    },
    {
      "lat": 41.0611341,
      "lng": 28.9367798
    },
    {
      "lat": 41.0629376,
      "lng": 28.9342945
    },
    {
      "lat": 41.0645278,
      "lng": 28.9349817
    },
    {
      "lat": 41.0641406,
      "lng": 28.9364248
    },
    {
      "lat": 41.065812,
      "lng": 28.9359438
    },
    {
      "lat": 41.065805,
      "lng": 28.9338636
    },
    {
      "lat": 41.0691951,
      "lng": 28.9321193
    },
    {
      "lat": 41.069928,
      "lng": 28.9271924
    },
    {
      "lat": 41.0667071,
      "lng": 28.9211362
    },
    {
      "lat": 41.0694856,
      "lng": 28.9155561
    },
    {
      "lat": 41.0719796,
      "lng": 28.9136917
    },
    {
      "lat": 41.0745758,
      "lng": 28.9173204
    },
    {
      "lat": 41.0788112,
      "lng": 28.9152172
    },
    {
      "lat": 41.0891533,
      "lng": 28.9194636
    },
    {
      "lat": 41.0930735,
      "lng": 28.9226925
    },
    {
      "lat": 41.097254,
      "lng": 28.9170104
    },
    {
      "lat": 41.1026692,
      "lng": 28.9195878
    },
    {
      "lat": 41.1046122,
      "lng": 28.9170676
    },
    {
      "lat": 41.10497,
      "lng": 28.9184599
    },
    {
      "lat": 41.1082513,
      "lng": 28.9186907
    },
    {
      "lat": 41.1090938,
      "lng": 28.9207532
    },
    {
      "lat": 41.1140073,
      "lng": 28.918085
    },
    {
      "lat": 41.1140743,
      "lng": 28.9105401
    },
    {
      "lat": 41.1155764,
      "lng": 28.9094082
    },
    {
      "lat": 41.1171794,
      "lng": 28.9105073
    },
    {
      "lat": 41.1197328,
      "lng": 28.907278
    },
    {
      "lat": 41.122266,
      "lng": 28.9068249
    },
    {
      "lat": 41.1211919,
      "lng": 28.9016221
    },
    {
      "lat": 41.1223778,
      "lng": 28.9017341
    },
    {
      "lat": 41.1223741,
      "lng": 28.9041326
    },
    {
      "lat": 41.1246916,
      "lng": 28.9065442
    },
    {
      "lat": 41.1284812,
      "lng": 28.901259
    },
    {
      "lat": 41.1331901,
      "lng": 28.8992472
    },
    {
      "lat": 41.1354639,
      "lng": 28.8962282
    },
    {
      "lat": 41.1372055,
      "lng": 28.8901902
    },
    {
      "lat": 41.1451388,
      "lng": 28.8851157
    },
    {
      "lat": 41.1454637,
      "lng": 28.88056
    },
    {
      "lat": 41.1423255,
      "lng": 28.8748743
    },
    {
      "lat": 41.144183,
      "lng": 28.8737232
    },
    {
      "lat": 41.1480217,
      "lng": 28.8759843
    },
    {
      "lat": 41.1503433,
      "lng": 28.8757787
    },
    {
      "lat": 41.1526959,
      "lng": 28.8724899
    },
    {
      "lat": 41.1518291,
      "lng": 28.8665702
    },
    {
      "lat": 41.1571531,
      "lng": 28.8669401
    },
    {
      "lat": 41.1597839,
      "lng": 28.8614726
    },
    {
      "lat": 41.1510862,
      "lng": 28.8426855
    },
    {
      "lat": 41.1476502,
      "lng": 28.8409589
    },
    {
      "lat": 41.141954,
      "lng": 28.8329425
    },
    {
      "lat": 41.1336351,
      "lng": 28.8332728
    },
    {
      "lat": 41.135669,
      "lng": 28.8284204
    },
    {
      "lat": 41.1363045,
      "lng": 28.8151956
    },
    {
      "lat": 41.1411764,
      "lng": 28.8151483
    },
    {
      "lat": 41.1429454,
      "lng": 28.81725
    },
    {
      "lat": 41.1529024,
      "lng": 28.8163474
    },
    {
      "lat": 41.1543169,
      "lng": 28.8147315
    },
    {
      "lat": 41.1597111,
      "lng": 28.8162581
    },
    {
      "lat": 41.1638961,
      "lng": 28.8137721
    },
    {
      "lat": 41.1745391,
      "lng": 28.8137165
    },
    {
      "lat": 41.1755728,
      "lng": 28.8142348
    },
    {
      "lat": 41.1753677,
      "lng": 28.8198151
    },
    {
      "lat": 41.1789753,
      "lng": 28.8197615
    },
    {
      "lat": 41.1825197,
      "lng": 28.8214361
    },
    {
      "lat": 41.1867962,
      "lng": 28.8178816
    },
    {
      "lat": 41.1966376,
      "lng": 28.8191492
    },
    {
      "lat": 41.2010509,
      "lng": 28.8160451
    },
    {
      "lat": 41.2029988,
      "lng": 28.8192382
    },
    {
      "lat": 41.2071926,
      "lng": 28.8207791
    },
    {
      "lat": 41.2107369,
      "lng": 28.8179675
    },
    {
      "lat": 41.2113276,
      "lng": 28.8151941
    },
    {
      "lat": 41.2200181,
      "lng": 28.8088621
    },
    {
      "lat": 41.2231037,
      "lng": 28.7965333
    },
    {
      "lat": 41.2258318,
      "lng": 28.7960223
    },
    {
      "lat": 41.2270366,
      "lng": 28.7976933
    },
    {
      "lat": 41.229087,
      "lng": 28.7974552
    },
    {
      "lat": 41.2336038,
      "lng": 28.7941909
    },
    {
      "lat": 41.2369346,
      "lng": 28.788779
    },
    {
      "lat": 41.2406691,
      "lng": 28.7885677
    },
    {
      "lat": 41.2434252,
      "lng": 28.786703
    },
    {
      "lat": 41.2475805,
      "lng": 28.7876244
    },
    {
      "lat": 41.2577939,
      "lng": 28.7790801
    },
    {
      "lat": 41.2583853,
      "lng": 28.7748204
    },
    {
      "lat": 41.2693818,
      "lng": 28.770023
    },
    {
      "lat": 41.2703166,
      "lng": 28.7700822
    },
    {
      "lat": 41.2701831,
      "lng": 28.7763011
    },
    {
      "lat": 41.2720972,
      "lng": 28.7762418
    },
    {
      "lat": 41.2728539,
      "lng": 28.7777225
    },
    {
      "lat": 41.2761034,
      "lng": 28.7774856
    },
    {
      "lat": 41.2796197,
      "lng": 28.7812762
    },
    {
      "lat": 41.2953296,
      "lng": 28.7851259
    },
    {
      "lat": 41.2980439,
      "lng": 28.7847113
    },
    {
      "lat": 41.305163,
      "lng": 28.7873766
    },
    {
      "lat": 41.3059947,
      "lng": 28.7887221
    },
    {
      "lat": 41.3019957,
      "lng": 28.7977055
    },
    {
      "lat": 41.3035934,
      "lng": 28.8006272
    },
    {
      "lat": 41.3034165,
      "lng": 28.8039297
    },
    {
      "lat": 41.295704,
      "lng": 28.8153183
    },
    {
      "lat": 41.2944146,
      "lng": 28.8201918
    },
    {
      "lat": 41.2923052,
      "lng": 28.8199482
    },
    {
      "lat": 41.291143,
      "lng": 28.8274024
    },
    {
      "lat": 41.2878327,
      "lng": 28.8355966
    },
    {
      "lat": 41.2872734,
      "lng": 28.8454995
    },
    {
      "lat": 41.2821926,
      "lng": 28.8550232
    },
    {
      "lat": 41.2770398,
      "lng": 28.873718
    },
    {
      "lat": 41.2743758,
      "lng": 28.8875598
    },
    {
      "lat": 41.2752905,
      "lng": 28.9021654
    },
    {
      "lat": 41.2720214,
      "lng": 28.9098219
    },
    {
      "lat": 41.2719151,
      "lng": 28.9218496
    },
    {
      "lat": 41.264926,
      "lng": 28.937306
    },
    {
      "lat": 41.2621955,
      "lng": 28.9494334
    },
    {
      "lat": 41.2587948,
      "lng": 28.9484772
    },
    {
      "lat": 41.2563245,
      "lng": 28.9432534
    },
    {
      "lat": 41.2511937,
      "lng": 28.9403044
    },
    {
      "lat": 41.2484065,
      "lng": 28.9407257
    },
    {
      "lat": 41.2424329,
      "lng": 28.9366793
    },
    {
      "lat": 41.2372021,
      "lng": 28.9357153
    },
    {
      "lat": 41.2319768,
      "lng": 28.9325702
    },
    {
      "lat": 41.2295893,
      "lng": 28.9351648
    },
    {
      "lat": 41.2249634,
      "lng": 28.9349121
    },
    {
      "lat": 41.2253436,
      "lng": 28.9370184
    },
    {
      "lat": 41.2223018,
      "lng": 28.9371027
    },
    {
      "lat": 41.2234425,
      "lng": 28.9382823
    },
    {
      "lat": 41.222175,
      "lng": 28.938535
    },
    {
      "lat": 41.2214779,
      "lng": 28.9417368
    },
    {
      "lat": 41.2208004,
      "lng": 28.9532614
    },
    {
      "lat": 41.2192808,
      "lng": 28.9538488
    },
    {
      "lat": 41.2146467,
      "lng": 28.9534025
    },
    {
      "lat": 41.2034057,
      "lng": 28.9477696
    },
    {
      "lat": 41.1992238,
      "lng": 28.9480441
    },
    {
      "lat": 41.1950064,
      "lng": 28.9506714
    },
    {
      "lat": 41.1936445,
      "lng": 28.9540577
    },
    {
      "lat": 41.164246,
      "lng": 28.9523171
    }
  ],
  "Fatih": [
    {
      "lat": 41.0167747,
      "lng": 28.9767965
    },
    {
      "lat": 41.0174473,
      "lng": 28.9865149
    },
    {
      "lat": 41.0130039,
      "lng": 28.9880682
    },
    {
      "lat": 41.0063238,
      "lng": 28.9860409
    },
    {
      "lat": 41.0025894,
      "lng": 28.9813953
    },
    {
      "lat": 41.0017655,
      "lng": 28.9776073
    },
    {
      "lat": 41.0012121,
      "lng": 28.9786894
    },
    {
      "lat": 41.0023348,
      "lng": 28.964943
    },
    {
      "lat": 41.0020846,
      "lng": 28.9608645
    },
    {
      "lat": 41.0009026,
      "lng": 28.9654464
    },
    {
      "lat": 41.0010632,
      "lng": 28.9581975
    },
    {
      "lat": 41.0018663,
      "lng": 28.9584351
    },
    {
      "lat": 41.0022146,
      "lng": 28.9541165
    },
    {
      "lat": 41.0012236,
      "lng": 28.9528696
    },
    {
      "lat": 40.9992127,
      "lng": 28.9537328
    },
    {
      "lat": 40.9982554,
      "lng": 28.9610514
    },
    {
      "lat": 40.9983668,
      "lng": 28.9534297
    },
    {
      "lat": 40.9962017,
      "lng": 28.9461377
    },
    {
      "lat": 40.9982607,
      "lng": 28.9394387
    },
    {
      "lat": 41.0003645,
      "lng": 28.937978
    },
    {
      "lat": 41.0017218,
      "lng": 28.9387601
    },
    {
      "lat": 40.9998484,
      "lng": 28.9350211
    },
    {
      "lat": 40.9952446,
      "lng": 28.932315
    },
    {
      "lat": 40.9917655,
      "lng": 28.927898
    },
    {
      "lat": 40.9910792,
      "lng": 28.9294442
    },
    {
      "lat": 40.9927495,
      "lng": 28.9301473
    },
    {
      "lat": 40.9909443,
      "lng": 28.929591
    },
    {
      "lat": 40.9913796,
      "lng": 28.9278438
    },
    {
      "lat": 40.9877495,
      "lng": 28.9238398
    },
    {
      "lat": 40.9878682,
      "lng": 28.9191301
    },
    {
      "lat": 40.9951517,
      "lng": 28.9207597
    },
    {
      "lat": 41.0005226,
      "lng": 28.9197955
    },
    {
      "lat": 41.0160879,
      "lng": 28.9217816
    },
    {
      "lat": 41.0206888,
      "lng": 28.9244098
    },
    {
      "lat": 41.0243619,
      "lng": 28.9296475
    },
    {
      "lat": 41.0314669,
      "lng": 28.9361881
    },
    {
      "lat": 41.033317,
      "lng": 28.9400293
    },
    {
      "lat": 41.0373909,
      "lng": 28.9391852
    },
    {
      "lat": 41.0397306,
      "lng": 28.9417027
    },
    {
      "lat": 41.04086,
      "lng": 28.9448171
    },
    {
      "lat": 41.0368212,
      "lng": 28.946942
    },
    {
      "lat": 41.0352998,
      "lng": 28.9492422
    },
    {
      "lat": 41.0319849,
      "lng": 28.9501349
    },
    {
      "lat": 41.0308557,
      "lng": 28.9526135
    },
    {
      "lat": 41.0292469,
      "lng": 28.9531078
    },
    {
      "lat": 41.0285015,
      "lng": 28.9573103
    },
    {
      "lat": 41.0196541,
      "lng": 28.9660276
    },
    {
      "lat": 41.0196342,
      "lng": 28.9696293
    },
    {
      "lat": 41.0168124,
      "lng": 28.9767624
    }
  ],
  "Gaziosmanpaşa": [
    {
      "lat": 41.0570085,
      "lng": 28.932256
    },
    {
      "lat": 41.0557436,
      "lng": 28.9300674
    },
    {
      "lat": 41.0561786,
      "lng": 28.9270869
    },
    {
      "lat": 41.0542754,
      "lng": 28.927159
    },
    {
      "lat": 41.0557798,
      "lng": 28.9257889
    },
    {
      "lat": 41.0545494,
      "lng": 28.9243224
    },
    {
      "lat": 41.0558913,
      "lng": 28.9238392
    },
    {
      "lat": 41.0534235,
      "lng": 28.9221353
    },
    {
      "lat": 41.055436,
      "lng": 28.9164713
    },
    {
      "lat": 41.0526622,
      "lng": 28.9147319
    },
    {
      "lat": 41.0516259,
      "lng": 28.9109414
    },
    {
      "lat": 41.0554936,
      "lng": 28.909442
    },
    {
      "lat": 41.0600168,
      "lng": 28.9031032
    },
    {
      "lat": 41.0650805,
      "lng": 28.9003725
    },
    {
      "lat": 41.0699612,
      "lng": 28.8932872
    },
    {
      "lat": 41.0760334,
      "lng": 28.8803924
    },
    {
      "lat": 41.0816349,
      "lng": 28.8743359
    },
    {
      "lat": 41.087017,
      "lng": 28.8807045
    },
    {
      "lat": 41.0902316,
      "lng": 28.8890518
    },
    {
      "lat": 41.0909744,
      "lng": 28.9089919
    },
    {
      "lat": 41.0943741,
      "lng": 28.9211242
    },
    {
      "lat": 41.0930735,
      "lng": 28.9226925
    },
    {
      "lat": 41.0891533,
      "lng": 28.9194636
    },
    {
      "lat": 41.0788112,
      "lng": 28.9152172
    },
    {
      "lat": 41.0745758,
      "lng": 28.9173204
    },
    {
      "lat": 41.0728996,
      "lng": 28.9160885
    },
    {
      "lat": 41.072687,
      "lng": 28.9134733
    },
    {
      "lat": 41.0694856,
      "lng": 28.9155561
    },
    {
      "lat": 41.0667071,
      "lng": 28.9211362
    },
    {
      "lat": 41.069928,
      "lng": 28.9271924
    },
    {
      "lat": 41.0691951,
      "lng": 28.9321193
    },
    {
      "lat": 41.065805,
      "lng": 28.9338636
    },
    {
      "lat": 41.065812,
      "lng": 28.9359438
    },
    {
      "lat": 41.0641406,
      "lng": 28.9364248
    },
    {
      "lat": 41.0645278,
      "lng": 28.9349817
    },
    {
      "lat": 41.0629376,
      "lng": 28.9342945
    },
    {
      "lat": 41.0611341,
      "lng": 28.9367798
    },
    {
      "lat": 41.0593281,
      "lng": 28.9366281
    },
    {
      "lat": 41.0595277,
      "lng": 28.9391967
    },
    {
      "lat": 41.057793,
      "lng": 28.9382791
    },
    {
      "lat": 41.0566406,
      "lng": 28.9354583
    },
    {
      "lat": 41.0574993,
      "lng": 28.9318098
    }
  ],
  "Güngören": [
    {
      "lat": 41.0339974,
      "lng": 28.8854573
    },
    {
      "lat": 41.0291007,
      "lng": 28.8908825
    },
    {
      "lat": 41.0226141,
      "lng": 28.8854227
    },
    {
      "lat": 41.0207747,
      "lng": 28.887326
    },
    {
      "lat": 41.0174142,
      "lng": 28.8867534
    },
    {
      "lat": 41.0190267,
      "lng": 28.8985146
    },
    {
      "lat": 41.0209397,
      "lng": 28.9005899
    },
    {
      "lat": 41.0196685,
      "lng": 28.9009016
    },
    {
      "lat": 41.0134422,
      "lng": 28.8998795
    },
    {
      "lat": 41.0066949,
      "lng": 28.8959518
    },
    {
      "lat": 41.0031976,
      "lng": 28.8904885
    },
    {
      "lat": 41.001414,
      "lng": 28.8848379
    },
    {
      "lat": 41.0062398,
      "lng": 28.8814773
    },
    {
      "lat": 41.0165304,
      "lng": 28.8808028
    },
    {
      "lat": 41.0163942,
      "lng": 28.8794126
    },
    {
      "lat": 41.0081175,
      "lng": 28.8746724
    },
    {
      "lat": 41.0062437,
      "lng": 28.8706019
    },
    {
      "lat": 41.0175556,
      "lng": 28.8601491
    },
    {
      "lat": 41.0190518,
      "lng": 28.8631331
    },
    {
      "lat": 41.0275909,
      "lng": 28.8590372
    },
    {
      "lat": 41.0292347,
      "lng": 28.8599337
    },
    {
      "lat": 41.029813,
      "lng": 28.8630936
    },
    {
      "lat": 41.0276721,
      "lng": 28.872314
    },
    {
      "lat": 41.0384466,
      "lng": 28.8712227
    },
    {
      "lat": 41.0367972,
      "lng": 28.8744317
    },
    {
      "lat": 41.0318455,
      "lng": 28.8764859
    },
    {
      "lat": 41.0339612,
      "lng": 28.8846356
    }
  ],
  "Sultangazi": [
    {
      "lat": 41.0894432,
      "lng": 28.8863232
    },
    {
      "lat": 41.0855297,
      "lng": 28.8782708
    },
    {
      "lat": 41.0816349,
      "lng": 28.8743359
    },
    {
      "lat": 41.0908415,
      "lng": 28.8631231
    },
    {
      "lat": 41.1104649,
      "lng": 28.8484986
    },
    {
      "lat": 41.1123267,
      "lng": 28.8454242
    },
    {
      "lat": 41.1190494,
      "lng": 28.8452476
    },
    {
      "lat": 41.1298603,
      "lng": 28.8281592
    },
    {
      "lat": 41.1334533,
      "lng": 28.8245247
    },
    {
      "lat": 41.1354711,
      "lng": 28.8249326
    },
    {
      "lat": 41.135669,
      "lng": 28.8284204
    },
    {
      "lat": 41.1336351,
      "lng": 28.8332728
    },
    {
      "lat": 41.141954,
      "lng": 28.8329425
    },
    {
      "lat": 41.1476502,
      "lng": 28.8409589
    },
    {
      "lat": 41.1510862,
      "lng": 28.8426855
    },
    {
      "lat": 41.1597839,
      "lng": 28.8614726
    },
    {
      "lat": 41.1571531,
      "lng": 28.8669401
    },
    {
      "lat": 41.1518291,
      "lng": 28.8665702
    },
    {
      "lat": 41.1526959,
      "lng": 28.8724899
    },
    {
      "lat": 41.1503433,
      "lng": 28.8757787
    },
    {
      "lat": 41.1480217,
      "lng": 28.8759843
    },
    {
      "lat": 41.144183,
      "lng": 28.8737232
    },
    {
      "lat": 41.1423255,
      "lng": 28.8748743
    },
    {
      "lat": 41.1454637,
      "lng": 28.88056
    },
    {
      "lat": 41.1451388,
      "lng": 28.8851157
    },
    {
      "lat": 41.1390438,
      "lng": 28.888199
    },
    {
      "lat": 41.1331901,
      "lng": 28.8992472
    },
    {
      "lat": 41.1284812,
      "lng": 28.901259
    },
    {
      "lat": 41.1246916,
      "lng": 28.9065442
    },
    {
      "lat": 41.1223741,
      "lng": 28.9041326
    },
    {
      "lat": 41.1223778,
      "lng": 28.9017341
    },
    {
      "lat": 41.1211919,
      "lng": 28.9016221
    },
    {
      "lat": 41.122266,
      "lng": 28.9068249
    },
    {
      "lat": 41.1197328,
      "lng": 28.907278
    },
    {
      "lat": 41.1171794,
      "lng": 28.9105073
    },
    {
      "lat": 41.1155764,
      "lng": 28.9094082
    },
    {
      "lat": 41.1140743,
      "lng": 28.9105401
    },
    {
      "lat": 41.1140073,
      "lng": 28.918085
    },
    {
      "lat": 41.1090938,
      "lng": 28.9207532
    },
    {
      "lat": 41.1082513,
      "lng": 28.9186907
    },
    {
      "lat": 41.10497,
      "lng": 28.9184599
    },
    {
      "lat": 41.1046122,
      "lng": 28.9170676
    },
    {
      "lat": 41.1026692,
      "lng": 28.9195878
    },
    {
      "lat": 41.0976654,
      "lng": 28.9169997
    },
    {
      "lat": 41.0943741,
      "lng": 28.9211242
    },
    {
      "lat": 41.0909744,
      "lng": 28.9089919
    },
    {
      "lat": 41.0902316,
      "lng": 28.8890518
    }
  ],
  "Zeytinburnu": [
    {
      "lat": 40.9794515,
      "lng": 28.8946274
    },
    {
      "lat": 40.9804106,
      "lng": 28.895057
    },
    {
      "lat": 40.9791836,
      "lng": 28.8932814
    },
    {
      "lat": 40.9808156,
      "lng": 28.8941317
    },
    {
      "lat": 40.9810222,
      "lng": 28.8913287
    },
    {
      "lat": 40.9801484,
      "lng": 28.8931152
    },
    {
      "lat": 40.9798492,
      "lng": 28.8916094
    },
    {
      "lat": 40.977898,
      "lng": 28.8915841
    },
    {
      "lat": 40.9821418,
      "lng": 28.8899451
    },
    {
      "lat": 40.9836281,
      "lng": 28.8911194
    },
    {
      "lat": 40.9906024,
      "lng": 28.8916562
    },
    {
      "lat": 40.9956265,
      "lng": 28.8941944
    },
    {
      "lat": 40.9998184,
      "lng": 28.8918508
    },
    {
      "lat": 41.0134422,
      "lng": 28.8998795
    },
    {
      "lat": 41.0196685,
      "lng": 28.9009016
    },
    {
      "lat": 41.0277257,
      "lng": 28.8990696
    },
    {
      "lat": 41.0324976,
      "lng": 28.9119201
    },
    {
      "lat": 41.0258371,
      "lng": 28.9199497
    },
    {
      "lat": 41.0285575,
      "lng": 28.9241806
    },
    {
      "lat": 41.0245506,
      "lng": 28.9293956
    },
    {
      "lat": 41.0206888,
      "lng": 28.9244098
    },
    {
      "lat": 41.0160879,
      "lng": 28.9217816
    },
    {
      "lat": 41.0005226,
      "lng": 28.9197955
    },
    {
      "lat": 40.9951517,
      "lng": 28.9207597
    },
    {
      "lat": 40.9878682,
      "lng": 28.9191301
    },
    {
      "lat": 40.9857133,
      "lng": 28.911879
    },
    {
      "lat": 40.9816592,
      "lng": 28.9085489
    },
    {
      "lat": 40.9793239,
      "lng": 28.9029556
    },
    {
      "lat": 40.9799132,
      "lng": 28.8970522
    },
    {
      "lat": 40.9790222,
      "lng": 28.8964513
    },
    {
      "lat": 40.9799213,
      "lng": 28.8968
    },
    {
      "lat": 40.9791194,
      "lng": 28.895829
    },
    {
      "lat": 40.9800995,
      "lng": 28.8962475
    },
    {
      "lat": 40.9793138,
      "lng": 28.8952389
    },
    {
      "lat": 40.9803262,
      "lng": 28.8952068
    }
  ],
  "Küçükçekmece": [
    {
      "lat": 40.9815173,
      "lng": 28.7555902
    },
    {
      "lat": 41.044572,
      "lng": 28.7397863
    },
    {
      "lat": 41.0528023,
      "lng": 28.7407052
    },
    {
      "lat": 41.0584204,
      "lng": 28.7436628
    },
    {
      "lat": 41.0591214,
      "lng": 28.7452733
    },
    {
      "lat": 41.062082,
      "lng": 28.7443371
    },
    {
      "lat": 41.061021,
      "lng": 28.755918
    },
    {
      "lat": 41.0641088,
      "lng": 28.7909668
    },
    {
      "lat": 41.061291,
      "lng": 28.8116116
    },
    {
      "lat": 41.0465023,
      "lng": 28.8079843
    },
    {
      "lat": 41.0375949,
      "lng": 28.8107326
    },
    {
      "lat": 41.027182,
      "lng": 28.8109991
    },
    {
      "lat": 41.027953,
      "lng": 28.8083935
    },
    {
      "lat": 41.0161334,
      "lng": 28.8059569
    },
    {
      "lat": 41.0150551,
      "lng": 28.8082437
    },
    {
      "lat": 41.0077295,
      "lng": 28.809046
    },
    {
      "lat": 41.0026132,
      "lng": 28.8120146
    },
    {
      "lat": 41.0005848,
      "lng": 28.8117338
    },
    {
      "lat": 40.9955354,
      "lng": 28.8162176
    },
    {
      "lat": 40.9950138,
      "lng": 28.8201583
    },
    {
      "lat": 40.9931186,
      "lng": 28.8213057
    },
    {
      "lat": 40.9945503,
      "lng": 28.8159633
    },
    {
      "lat": 40.9995644,
      "lng": 28.8103968
    },
    {
      "lat": 41.0005109,
      "lng": 28.8031143
    },
    {
      "lat": 40.9980023,
      "lng": 28.7975907
    },
    {
      "lat": 40.9963806,
      "lng": 28.7970395
    },
    {
      "lat": 40.9928463,
      "lng": 28.7977966
    },
    {
      "lat": 40.9931907,
      "lng": 28.7990808
    },
    {
      "lat": 40.9897842,
      "lng": 28.7994318
    },
    {
      "lat": 40.9899091,
      "lng": 28.8009484
    },
    {
      "lat": 40.9850366,
      "lng": 28.8020416
    },
    {
      "lat": 40.9842598,
      "lng": 28.8006917
    },
    {
      "lat": 40.9862245,
      "lng": 28.7990171
    },
    {
      "lat": 40.9891783,
      "lng": 28.7923865
    },
    {
      "lat": 40.9866443,
      "lng": 28.7885011
    },
    {
      "lat": 40.9854688,
      "lng": 28.7834439
    },
    {
      "lat": 40.9865507,
      "lng": 28.7734523
    },
    {
      "lat": 40.9824936,
      "lng": 28.7757386
    },
    {
      "lat": 40.9773627,
      "lng": 28.77519
    },
    {
      "lat": 40.9806553,
      "lng": 28.7728431
    },
    {
      "lat": 40.9819856,
      "lng": 28.7756661
    },
    {
      "lat": 40.9838491,
      "lng": 28.7752159
    },
    {
      "lat": 40.9891872,
      "lng": 28.7717828
    },
    {
      "lat": 40.9898107,
      "lng": 28.7701569
    },
    {
      "lat": 40.9885641,
      "lng": 28.7714043
    },
    {
      "lat": 40.9881166,
      "lng": 28.7700118
    },
    {
      "lat": 40.987963,
      "lng": 28.7719021
    },
    {
      "lat": 40.9824219,
      "lng": 28.7753451
    },
    {
      "lat": 40.981859,
      "lng": 28.7693569
    },
    {
      "lat": 40.981272,
      "lng": 28.7724195
    },
    {
      "lat": 40.9789808,
      "lng": 28.7727441
    },
    {
      "lat": 40.9770363,
      "lng": 28.7747685
    },
    {
      "lat": 40.9799345,
      "lng": 28.7682876
    },
    {
      "lat": 40.9820637,
      "lng": 28.7670833
    },
    {
      "lat": 40.9819705,
      "lng": 28.7693672
    },
    {
      "lat": 40.9829717,
      "lng": 28.7672749
    },
    {
      "lat": 40.9846402,
      "lng": 28.7675753
    },
    {
      "lat": 40.9834658,
      "lng": 28.7662556
    },
    {
      "lat": 40.9816273,
      "lng": 28.7665775
    },
    {
      "lat": 40.9802298,
      "lng": 28.7628687
    },
    {
      "lat": 40.9801868,
      "lng": 28.7559765
    },
    {
      "lat": 40.9813328,
      "lng": 28.755647
    }
  ]
};
