-- CreateTable
CREATE TABLE `chat_conversations` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `customer_id` INTEGER NOT NULL,
    `venue_id` INTEGER NOT NULL,
    `status` ENUM('OPEN', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    `open_customer_id` INTEGER NULL,
    `opened_off_duty` BOOLEAN NOT NULL DEFAULT false,
    `last_message_id` INTEGER NULL,
    `last_message_at` DATETIME(3) NOT NULL,
    `last_customer_message_id` INTEGER NULL,
    `last_staff_message_id` INTEGER NULL,
    `customer_last_read_id` INTEGER NOT NULL DEFAULT 0,
    `staff_last_read_id` INTEGER NOT NULL DEFAULT 0,
    `closed_at` DATETIME(3) NULL,
    `close_reason` ENUM('CUSTOMER', 'STAFF', 'INACTIVE', 'CUSTOMER_DEACTIVATED') NULL,
    `closed_by_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `chat_conversations_open_customer_id_key`(`open_customer_id`),
    INDEX `chat_conversations_customer_id_created_at_idx`(`customer_id`, `created_at`),
    INDEX `chat_conversations_venue_id_idx`(`venue_id`),
    INDEX `chat_conversations_venue_id_status_last_message_at_idx`(`venue_id`, `status`, `last_message_at`),
    INDEX `chat_conversations_status_last_message_at_idx`(`status`, `last_message_at`),
    INDEX `chat_conversations_status_closed_at_idx`(`status`, `closed_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `chat_messages` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `conversation_id` INTEGER NOT NULL,
    `sender_id` INTEGER NULL,
    `sender_role` ENUM('CUSTOMER', 'STAFF', 'ADMIN', 'SYSTEM') NOT NULL,
    `kind` ENUM('TEXT', 'SUMMARY', 'SYSTEM') NOT NULL DEFAULT 'TEXT',
    `body` VARCHAR(1024) NOT NULL,
    `client_msg_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `chat_messages_conversation_id_id_idx`(`conversation_id`, `id`),
    INDEX `chat_messages_created_at_idx`(`created_at`),
    UNIQUE INDEX `chat_messages_sender_id_client_msg_id_key`(`sender_id`, `client_msg_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `chat_conversations` ADD CONSTRAINT `chat_conversations_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `chat_conversations` ADD CONSTRAINT `chat_conversations_venue_id_fkey` FOREIGN KEY (`venue_id`) REFERENCES `venues`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `chat_messages` ADD CONSTRAINT `chat_messages_conversation_id_fkey` FOREIGN KEY (`conversation_id`) REFERENCES `chat_conversations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
