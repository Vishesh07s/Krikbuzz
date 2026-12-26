import { createClient } from '@redis/client'

export async function connectRedisLive({ url, channel, onFrame, onDisconnect }) {
  const publisher = createClient({ url, disableOfflineQueue: true })
  const subscriber = publisher.duplicate()
  let timer

  function close() {
    for (const client of [subscriber, publisher]) {
      if (client.isOpen) client.destroy()
    }
  }

  for (const client of [publisher, subscriber]) {
    client.on('error', () => onDisconnect())
  }

  try {
    const connect = async () => {
      await Promise.all([publisher.connect(), subscriber.connect()])
      await subscriber.subscribe(channel, data => {
        let frame
        try {
          frame = JSON.parse(data)
        } catch {
          return
        }
        onFrame(frame)
      })
    }
    await Promise.race([
      connect(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Redis live feed connection timed out')), 8000)
      })
    ])
  } catch {
    close()
    throw new Error('Redis live feed unavailable')
  } finally {
    clearTimeout(timer)
  }

  return {
    isReady: () => publisher.isReady && subscriber.isReady,
    publish(frame) {
      // PostgreSQL already committed the data. Reconnecting clients recover via history.
      publisher.publish(channel, JSON.stringify(frame)).catch(onDisconnect)
    },
    close
  }
}
