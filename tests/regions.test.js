/* Node.js 行政区索引测试：node tests/regions.test.js */
'use strict';

const regions = require('../src/regions.js');

let passed = 0;
const failures = [];
function check(condition, message) {
  passed += 1;
  if (!condition) failures.push(message);
}
function equal(actual, expected, message) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  passed += 1;
  if (!ok) failures.push(`${message}（期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}）`);
}

console.log('\n班级工具箱 · 县级行政区索引测试\n');

equal(regions.counts, { province: 32, city: 340, county: 2845, total: 3217 }, '索引包含 32 个省级、340 个市级、2845 个县级条目');
equal(regions.meta.sourceVersion, '2025.251231.260403', '索引来源版本');
equal(regions.meta.license, 'MIT', '数据源许可为 MIT');
assertAllUnique();

function assertAllUnique() {
  const codes = new Set();
  let duplicates = 0;
  let invalid = 0;
  for (const region of regions.regions) {
    if (codes.has(region.code)) duplicates += 1;
    codes.add(region.code);
    if (!region.name || !['province', 'city', 'county'].includes(region.level)) invalid += 1;
    if (!Number.isFinite(region.lat) || !Number.isFinite(region.lon)) invalid += 1;
    if (region.lat < 2 || region.lat > 55 || region.lon < 72 || region.lon > 137) invalid += 1;
    if (region.level !== 'province' && !region.province) invalid += 1;
  }
  equal(duplicates, 0, '行政区代码唯一');
  equal(invalid, 0, '行政区名称、层级与坐标范围合法');
}

const dongcheng = regions.find('110101');
equal([dongcheng.name, dongcheng.level, dongcheng.province, dongcheng.city, dongcheng.pinyin], ['东城区', 'county', '北京市', '北京市', 'dong cheng'], '按行政区代码查询东城区');
equal([regions.search('东城区')[0].name, regions.search('东城区')[0].code], ['东城区', '110101'], '完整区名排第一');
equal(regions.search('东城')[0].name, '东城区', '只输入区名也能找到');
equal(regions.search('dongcheng')[0].name, '东城区', '全拼也能找到');
equal(regions.search('北京 东城')[0].name, '东城区', '市 / 区多个关键词组合匹配');
equal(regions.search('北京市 东城区')[0].name, '东城区', '市、区全路径匹配');

const beijing = regions.search('北京', 30);
equal(beijing[0].name, '北京市', '搜索北京时直辖市排第一');
check(beijing.some((item) => item.name === '东城区' && item.level === 'county'), '搜索北京时列出下辖区');
equal(beijing.filter((item) => item.level === 'county').length, 16, '北京市下辖县级条目完整');

const chaoyang = regions.search('朝阳区', 10);
equal(chaoyang.slice(0, 2).map((item) => item.province), ['北京市', '吉林省'], '同名市辖区同时列出所属省份');
equal(regions.search('吉林 朝阳')[0].city, '长春市', '同名区可通过省份消歧');
equal(regions.search('潜江市').length, 1, '省直辖县级市不会重复出现');
equal(regions.search('东莞')[0].level, 'city', '不设区的地级市保留市级条目');
equal(regions.search('香港')[0].name, '香港特别行政区', '香港特别行政区可搜索');
equal(regions.search('台湾')[0].level, 'province', '台湾省保留省级中心点');
equal(regions.search('不存在的县名').length, 0, '无结果时返回空数组');
equal(regions.search('   ').length, 0, '空白关键词返回空数组');

const standardNearest = regions.nearest(39.9042, 116.4074, { levels: ['county'], maxDistanceKm: 250 });
equal(standardNearest.region.name, '东城区', '标准坐标匹配最近区');
check(standardNearest.distanceKm > 0 && standardNearest.distanceKm < 8, '最近县距离计算合理');
equal(regions.nearest(dongcheng.lat, dongcheng.lon, { levels: ['county'] }).region.name, '东城区', '位于区中心时匹配所在区');
equal(regions.nearest(dongcheng.lat, dongcheng.lon, { levels: ['county'] }).distanceKm, 0, '区中心坐标距离为 0');
equal(regions.nearest(22.3, 114.17, { levels: ['city'] }).region.name, '香港特别行政区', '香港附近市级最近为香港特别行政区');
check(regions.nearest(0, 0, { levels: ['county'], maxDistanceKm: 100 }) === null, '超出距离阈值返回 null');
check(regions.nearest(999, 0) === null && regions.nearest('bad', 114) === null, '非法坐标返回 null');

const searchLocation = regions.toLocation(dongcheng, { source: 'search' });
equal([searchLocation.name, searchLocation.admin1, searchLocation.admin2, searchLocation.adcode], ['东城区', '北京市', '北京市', '110101'], '搜索位置包含完整省 / 市 / 县信息');
equal([searchLocation.level, searchLocation.precision, searchLocation.source, searchLocation.country, searchLocation.timezone], ['county', 'county', 'search', '中国', 'Asia/Shanghai'], '搜索位置的精确层级和来源');
check(Math.abs(searchLocation.latitude - dongcheng.lat) < 0.001 && Math.abs(searchLocation.longitude - dongcheng.lon) < 0.001, '搜索位置使用县级中心坐标');

const gpsLocation = regions.toLocation(dongcheng, { source: 'gps', latitude: 39.9042, longitude: 116.4074, distanceKm: 2.8 });
equal([gpsLocation.name, gpsLocation.latitude, gpsLocation.longitude, gpsLocation.distanceKm, gpsLocation.source], ['东城区', 39.9042, 116.4074, 2.8, 'gps'], '自动定位保留实际坐标并附最近县与距离');

equal(regions.hierarchyLabel(regions.find('330106')), '浙江省 · 杭州市', '县级结果的所属省市');
equal(regions.hierarchyLabel(regions.find('330100')), '浙江省', '市级结果不重复显示城市名');
equal(regions.hierarchyLabel(regions.find('110101')), '北京市', '直辖市市辖区不重复显示省市');
equal(regions.hierarchyLabel(regions.find('429005')), '湖北省', '省直辖县级市只显示所属省');
equal([regions.formatDistance(0.36), regions.formatDistance(3.04), regions.formatDistance(12.6)], ['360 米', '3.0 公里', '13 公里'], '最近县距离展示');

console.log(`\n结果：${passed} 项断言通过，${failures.length} 项失败。\n`);
if (failures.length) {
  failures.forEach((failure, index) => console.error(`  ${index + 1}. ${failure}`));
  process.exit(1);
}
