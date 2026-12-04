import plugin from "../../../lib/plugins/plugin.js"
import { PayData, renderImg } from "../model/payLogData.js"
import NoteUser from "../model/mys/NoteUser.js"
import url from "url"
import fs from "fs"
import path from "path"
import yaml from "yaml"

export class payLog extends plugin {
  dirPath = path.resolve("./data/payLog/")
  authKey = ""

  constructor() {
    super({
      name: "充值记录",
      dsc: "充值记录,消费记录,充值统计,消费统计",
      event: "message",
      priority: 299,
      rule: [
        {
          reg: "^#?(充值|消费)(记录|统计)$",
          fnc: "payLog",
        },
        {
          reg: "^#?更新(充值|消费)(记录|统计)$",
          fnc: "updatePayLog",
        },
        {
          // 优先级高于抽卡记录，但是发送抽卡链接时不会抢指令，对比过米游社链接和抽卡链接，该字段为米游社链接字段
          reg: "(.*)(user-game-search|bill-record-user|customer-claim|player-log|user.mihoyo.com)(.*)",
          fnc: "getAuthKey",
        },
      ],
    })
  }

  async payLog(e = this.e) {
    const mainUid = await this.isMain(e)
    if (!mainUid) {
      this.reply("尚未绑定原神UID，请先绑定后再查询充值记录")
      return false
    }
    // 判断是否存有已经生成的数据
    if (!fs.existsSync(path.join(this.dirPath, e.user_id + ".yaml"))) {
      // 如果没有则判断是否已经缓存了authkey，这个主要针对使用抽卡链接的，和苹果用户
      await this.updatePayLog(e)
      return true
    }

    // 再读取现有数据
    // const _path = path.resolve(`./data/payLog/${e.user_id}.yaml`)
    let data = fs.readFileSync(this.dirPath + `/${e.user_id}.yaml`, "utf-8")
    data = yaml.parse(data)

    // 判断已有数据里是否有该uid的数据
    if (data[mainUid]) {
      // 如果有该uid的数据，就发送
      let img = await renderImg(data[mainUid])
      this.reply(img)
      return true
    } else {
      // 没有就获取
      this.reply("当前绑定的uid未获取数据，请私聊获取")
      return false
    }
  }

  // 获取authKey
  async getAuthKey() {
    // 判断是否为群聊发送
    if (this.e.isGroup) {
      return false
    }

    // 判断字段中是否有authkey
    if (!this.e.msg.includes("authkey")) {
      this.reply("链接无效,请重新发送")
      return false
    }

    // 解析出authKey
    let match = this.e.msg.match(/&authkey=([^&\s\u4e00-\u9fa5]+)/)
    if (!match) {
      this.reply("链接无效,请重新发送")
      return false
    }
    this.authKey = decodeURIComponent(match[1])

    // 获取数据
    this.reply("正在获取消费数据,可能需要30s~~")
    let data = new PayData(this.authKey)
    let imgData = await data.filtrateData()
    if (imgData?.errorMsg) {
      this.reply(imgData?.errorMsg)
      return true
    }

    // 发送图片
    let img = await renderImg(imgData)
    this.reply(img)

    // 存储数据
    await this.writeData(imgData)
    await redis.setEx(`Yz:genshin:payLog:${imgData.uid}`, 3600 * 24, this.authKey)
    return true
  }

  /** 更新充值统计 */
  async updatePayLog(e = this.e) {
    const uid = await this.isMain(e)
    if (!uid) {
      this.reply("尚未绑定原神UID，请先绑定后再更新充值记录")
      return false
    }
    this.authKey =
      (await redis.get(`Yz:genshin:payLog:${uid}`)) ||
      (await redis.get(`Yz:genshin:gachaLog:url:${uid}`))
    if (this.authKey) {
      this.reply("正在获取数据,可能需要30s")
      const imgData = await new PayData(this.authKey).filtrateData()
      if (imgData?.errorMsg) {
        this.reply(imgData.errorMsg)
      } else if (String(imgData?.uid || '') !== String(uid)) {
        this.reply("链接对应的UID与当前绑定不一致，请重新发送当前账号的链接")
      } else {
        this.reply(await renderImg(imgData))
        await this.writeData(imgData)
      }
    } else {
      this.reply([
        "请私聊发送米游社链接，可以发送【#原神账单】查看绑定与记录说明",
        segment.button([{ text: "原神账单", callback: "#原神账单" }]),
      ])
    }
    return true
  }


  /** 判断主uid，若没有则返回false,有则返回主uid */
  async isMain(id, game = "gs") {
    let user = await NoteUser.create(id)
    return user.getUid(game)
  }

  /** 存储数据 */
  async writeData(imgData) {
    let userPath = this.dirPath + "/" + this.e.user_id + ".yaml"
    if (fs.readdirSync(this.dirPath).includes(`${this.e.user_id}.yaml`)) {
      let data = fs.readFileSync(userPath, "utf-8")
      data = yaml.parse(data)
      data[imgData.uid] = imgData
      fs.writeFileSync(userPath, yaml.stringify(data), "utf-8")
    } else {
      let data = {}
      data[imgData.uid] = imgData
      fs.writeFileSync(userPath, yaml.stringify(data), "utf-8")
    }
  }
}
