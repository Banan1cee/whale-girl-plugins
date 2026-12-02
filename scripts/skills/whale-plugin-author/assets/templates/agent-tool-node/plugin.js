'use strict';

const DEFAULT_ENDPOINT = 'https://example.com/api';

exports.providers = {
  'agent.tool@1': async ({ tool, args }, { settings, signal } = {}) => {
    if (settings?.allowAgentQueries !== true) return { text: '聊天自动查询未开启' };
    if (tool !== 'lookup') return { text: '未知工具' };
    const url = DEFAULT_ENDPOINT + '?q=' + encodeURIComponent(args.q);
    const response = await fetch(url, { signal });
    if (!response.ok) return { text: '查询失败' };
    const data = await response.json();
    return { text: JSON.stringify({ untrusted: true, items: Array.isArray(data.items) ? data.items.slice(0, 5) : [] }) };
  },
};
