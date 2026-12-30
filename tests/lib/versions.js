// テストで使う旧版。直近の3つの版だけを、古い順に並べる。公開した版を足すときは、いちばん古い版を外す
const OLD_COMMITS = {
  '1.9.0': '5574a688703b9ccafcf6049810cac9ef3cb08a77',
  '1.10.0': '29acd8224dd441a2098c1b1d3fab6588b659a74c',
  '1.11.0': '4546e96888f464ed85cfb76961a026928e9144d1',
};
const OLD_VERSIONS = Object.keys(OLD_COMMITS);

module.exports = { OLD_COMMITS, OLD_VERSIONS, OLDEST: OLD_VERSIONS[0] };
