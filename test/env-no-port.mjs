// 路由/日程单测不需要真监听 loopback 口；在加载插件模块前关掉它。
process.env.DSH_WALLPAPER_NO_PORT = '1'
